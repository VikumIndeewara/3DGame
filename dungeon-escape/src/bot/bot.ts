import { setOpen } from "../rules/checker";
import { findTarget } from "../rules/items";
import type { Position } from "../rules/level";
import { CLAW_WINDUP } from "../rules/monster";
import { findPath } from "../rules/path";
import type { Random } from "../rules/random";
import type { GameState, Input, MonsterState } from "../rules/state";
import { LEAP_COST, TICK } from "../rules/step";
import { hasClearLine, isSolid } from "../rules/tiles";

// A bot that plays like a person: it knows the map (as a player does from the minimap),
// but it reacts late, takes wrong turns and doesn't always do the smart thing.

export interface Skill {
  /** Seconds before it reacts to what a monster does. */
  reaction: number;
  /** Chance, at each new tile, of wandering off for a moment. */
  wrongTurn: number;
  /** Chance of being careful when a calm monster is near: sneaking and waiting. */
  caution: number;
  /** Chance of panicking: backing away from a monster that blocks the route, often into a corner. */
  panic: number;
  /** Chance of sprinting when a monster is after it. */
  sprint: number;
  /** Chance of trying to leap when a monster attacks. */
  leap: number;
  /** Stamina it saves for a leap; 0 means sprinting until it is tired. */
  reserve: number;
}

export type SkillName = "beginner" | "average" | "expert";

export const SKILLS: Record<SkillName, Skill> = {
  beginner: { reaction: 0.45, wrongTurn: 0.08, caution: 0.15, panic: 0.7, sprint: 0.5, leap: 0.2, reserve: 0 },
  average: { reaction: 0.3, wrongTurn: 0.03, caution: 0.5, panic: 0.35, sprint: 0.8, leap: 0.5, reserve: 0 },
  expert: { reaction: 0.18, wrongTurn: 0.005, caution: 0.9, panic: 0.05, sprint: 1, leap: 0.9, reserve: LEAP_COST },
};

const THINK_EVERY = 6; // ticks between decisions: ten decisions per second
const DANGER_DISTANCE = 5;
const LONGEST_WAIT = 5; // seconds of waiting for one monster to look away

/** What the bot has decided to do until it thinks again. */
interface Plan {
  goal: Position;
  run: boolean;
  sneak: boolean;
  leap: boolean;
  wait: boolean;
}

/** Creates a bot for one game. Call it once per tick; it answers with the keys it presses. */
export function createBot(skill: Skill, random: Random): (state: GameState) => Input {
  const memory: MonsterState[][] = [];
  let tick = 0;
  let plan: Plan | null = null;
  let detour: { to: Position; until: number } | null = null;
  let lastTile = "";

  // Choices made once per meeting with a monster, so it doesn't change its mind constantly.
  let meeting: "none" | "calm" | "hunted" = "none";
  let isCareful = false;
  let willPanic = false;
  let willSprint = false;
  let willLeap = false;
  let wasAttacked = false;
  let waited = 0;

  /** The monsters as they were a moment ago: this is what makes the bot react late. */
  function rememberMonsters(state: GameState): MonsterState[] {
    memory.push(state.monsters);
    if (memory.length > Math.round(skill.reaction / TICK)) return memory.shift()!;
    return memory[0];
  }

  function think(state: GameState, monsters: MonsterState[]): Plan {
    const { player } = state;
    const me: Position = [Math.round(player.x), Math.round(player.z)];
    const path = findRoute(state, me);
    const next = path[0] ?? me;
    const calmPlan: Plan = { goal: next, run: false, sneak: false, leap: false, wait: false };

    const near = monsters
      .filter((monster) => distanceTo(monster, player.x, player.z) < DANGER_DISTANCE)
      .sort((a, b) => distanceTo(a, player.x, player.z) - distanceTo(b, player.x, player.z));
    const hunter = near.find((monster) => monster.mode !== "patrol");

    if (hunter) return escape(state, hunter, me, path);
    const watcher = near.find((monster) => hasClearLine(state, monster.x, monster.z, player.x, player.z));
    if (watcher) return sneakPast(state, watcher, calmPlan);

    meeting = "none";
    return wander(state, me, calmPlan);
  }

  /** A monster is after the bot. */
  function escape(state: GameState, hunter: MonsterState, me: Position, path: Position[]): Plan {
    if (meeting !== "hunted") {
      meeting = "hunted";
      willPanic = random() < skill.panic;
      willSprint = random() < skill.sprint;
    }
    detour = null;
    const { player } = state;

    const isAttacking = hunter.mode === "attack" && hunter.timer < CLAW_WINDUP;
    if (isAttacking && !wasAttacked) willLeap = random() < skill.leap;
    wasAttacked = isAttacking;

    // While a monster rests or is confused, it can't hurt anyone: go right past it.
    const isHarmless = hunter.mode === "confused" || (hunter.mode === "attack" && !isAttacking);
    const isInTheWay = path.slice(0, 4).some(([x, z]) => distanceTo(hunter, x, z) < 1.3);
    const leap = isAttacking && willLeap && player.stamina >= LEAP_COST;

    const goOn = isHarmless || !isInTheWay || leap || !willPanic;
    return {
      goal: goOn ? (path[0] ?? me) : stepAway(state, hunter, me),
      run: willSprint && player.stamina > skill.reserve,
      sneak: false,
      leap,
      wait: false,
    };
  }

  /** A calm monster is in view: a careful player sneaks, and waits while it looks this way. */
  function sneakPast(state: GameState, watcher: MonsterState, plan: Plan): Plan {
    if (meeting !== "calm") {
      meeting = "calm";
      isCareful = random() < skill.caution;
      waited = 0;
    }
    if (!isCareful) return plan;

    const { player } = state;
    const looksAt = (x: number, z: number): boolean => {
      const turn = Math.atan2(x - watcher.x, z - watcher.z) - watcher.facing;
      return Math.cos(turn) > 0.7 && distanceTo(watcher, x, z) < 4;
    };
    const wouldBeSeen = looksAt(plan.goal[0], plan.goal[1]) && !looksAt(player.x, player.z);
    if (wouldBeSeen && waited < LONGEST_WAIT) {
      waited += THINK_EVERY * TICK;
      return { ...plan, wait: true };
    }
    return { ...plan, sneak: distanceTo(watcher, player.x, player.z) < 3.5 };
  }

  /** Nothing is near: follow the route, but sometimes take a wrong turn. */
  function wander(state: GameState, me: Position, plan: Plan): Plan {
    const tile = me.join();
    if (tile !== lastTile && !detour && random() < skill.wrongTurn) {
      const to: Position = [me[0] + Math.floor(random() * 7) - 3, me[1] + Math.floor(random() * 7) - 3];
      if (!isSolid(state, to[0], to[1])) detour = { to, until: state.time + 1 + random() * 2 };
    }
    lastTile = tile;

    if (detour && (state.time > detour.until || detour.to.join() === tile)) detour = null;
    const wrongPath = detour && findPath(state, me, detour.to);
    return wrongPath ? { ...plan, goal: wrongPath[0] ?? me } : plan;
  }

  return (state) => {
    const monsters = rememberMonsters(state);
    if (!plan || tick % THINK_EVERY === 0) plan = think(state, monsters);
    tick++;

    const dx = plan.goal[0] - state.player.x;
    const dz = plan.goal[1] - state.player.z;
    const target = findTarget(state);
    return {
      // Small differences are ignored, or the bot would shake around its goal.
      moveX: plan.wait || Math.abs(dx) < 0.05 ? 0 : dx,
      moveZ: plan.wait || Math.abs(dz) < 0.05 ? 0 : dz,
      run: plan.run,
      sneak: plan.sneak,
      leap: plan.leap,
      use: target?.kind === "key" || (target?.kind === "door" && target.hasKey),
    };
  };
}

/** The way to the exit or, if it is still blocked, to the nearest useful key or door. */
export function findRoute(state: GameState, from: Position): Position[] {
  const toExit = findPath(state, from, state.level.exit);
  if (toExit) return toExit;

  const routes = [
    ...state.keys.map((key) => findPath(state, from, key.at)),
    ...state.doors.map((door, i) =>
      !door.open && state.held.includes(door.color) ? findPath(setOpen(state, i), from, door.at) : null,
    ),
  ].filter((route) => route !== null);
  return routes.sort((a, b) => a.length - b.length)[0] ?? [];
}

/** The neighbouring tile that is furthest from the monster. */
function stepAway(state: GameState, monster: MonsterState, [column, row]: Position): Position {
  const options: Position[] = [[column, row], [column + 1, row], [column - 1, row], [column, row + 1], [column, row - 1]];
  return options
    .filter(([x, z]) => !isSolid(state, x, z))
    .sort((a, b) => distanceTo(monster, b[0], b[1]) - distanceTo(monster, a[0], a[1]))[0];
}

function distanceTo(monster: MonsterState, x: number, z: number): number {
  return Math.hypot(monster.x - x, monster.z - z);
}
