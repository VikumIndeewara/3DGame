import type { Position } from "./level";
import { findPath } from "./path";
import type { GameState, MonsterState, Player } from "./state";
import { hasClearLine, tileAt } from "./tiles";

// The monster is always in one mode:
//   patrol --(sees or hears the player)--> alert --(short pause)--> chase
//   chase --(close enough)--> attack --(slash, then a rest)--> chase
//   chase --(no sign of the player for a while)--> patrol
//   any mode --(the player leaps over it)--> confused --(short pause)--> chase

export const PATROL_SPEED = 1.25; // tiles per second
export const CHASE_SPEED = 2.35;
const CHASE_WATER_SPEED = 0.8;
const TURN_SPEED = 5; // radians per second

export const SIGHT_DISTANCE = 3.5;
const SIGHT_HALF_ANGLE = (35 * Math.PI) / 180; // 35° to each side makes a 70° cone

export const ALERT_TIME = 1.5; // seconds between noticing the player and chasing
export const CONFUSED_TIME = 1;
const GIVE_UP_TIME = 3; // seconds without seeing or hearing the player
const TOUCH_DISTANCE = 0.55;

/** Seconds from raising the claws to the slash. The monster still moves during this. */
export const CLAW_WINDUP = 0.4;
/** Seconds for the whole attack: the wind-up, the slash and a rest. */
export const ATTACK_TIME = 1.2;
const ATTACK_START_DISTANCE = 0.75;
const CLAW_REACH = 0.95; // a little more, so stepping back slowly is not enough

export function stepMonster(state: GameState, monster: MonsterState, dt: number): MonsterState {
  const { player } = state;
  if (monster.mode === "confused") {
    const timer = monster.timer + dt;
    if (timer < CONFUSED_TIME) return { ...monster, timer };
    // It works out where the player went, so a leap gives a head start, not a free escape.
    return { ...monster, mode: "chase", timer: 0, lastSeen: [player.x, player.z] };
  }
  if (player.mode === "leap" && isTouching(monster, player)) {
    return { ...monster, mode: "confused", timer: 0 };
  }

  const noticed = canSee(state, monster) || canHear(state, monster) || isTouching(monster, player);
  const lastSeen: Position = noticed ? [player.x, player.z] : monster.lastSeen;

  switch (monster.mode) {
    case "patrol":
      if (noticed) return { ...monster, mode: "alert", timer: 0, lastSeen };
      return patrol(state, monster, dt);

    case "alert": {
      const timer = monster.timer + dt;
      if (timer >= ALERT_TIME) return { ...monster, mode: "chase", timer: 0, lastSeen };
      const facing = turnTowards(monster, lastSeen, dt);
      return { ...monster, timer, lastSeen, facing };
    }

    case "chase": {
      const timer = noticed ? 0 : monster.timer + dt;
      if (timer >= GIVE_UP_TIME) return { ...monster, mode: "patrol", timer: 0 };
      if (canReach(state, monster, ATTACK_START_DISTANCE)) {
        return { ...monster, mode: "attack", timer: 0, lastSeen };
      }
      return { ...chase(state, monster, lastSeen, dt), timer, lastSeen };
    }

    case "attack": {
      const timer = monster.timer + dt;
      if (timer >= ATTACK_TIME) return { ...monster, mode: "chase", timer: 0, lastSeen };
      if (timer >= CLAW_WINDUP) return { ...monster, timer, lastSeen }; // resting
      const goal: Position = [player.x, player.z];
      const moved = isTouching(monster, player)
        ? { ...monster, facing: turnTowards(monster, goal, dt) }
        : chase(state, monster, goal, dt);
      return { ...moved, timer, lastSeen: goal };
    }
  }
}

/** True in the one tick when the claws come down. */
export function slashes(before: MonsterState, after: MonsterState): boolean {
  return after.mode === "attack" && before.timer < CLAW_WINDUP && after.timer >= CLAW_WINDUP;
}

/** True if the claws come down in this tick and the player is in reach. */
export function landsHit(state: GameState, before: MonsterState, after: MonsterState): boolean {
  return slashes(before, after) && state.player.mode !== "leap" && canReach(state, after, CLAW_REACH);
}

function canReach(state: GameState, monster: MonsterState, reach: number): boolean {
  const { player } = state;
  const distance = Math.hypot(player.x - monster.x, player.z - monster.z);
  return distance <= reach && hasClearLine(state, monster.x, monster.z, player.x, player.z);
}

function isTouching(monster: MonsterState, player: Player): boolean {
  return Math.hypot(player.x - monster.x, player.z - monster.z) <= TOUCH_DISTANCE;
}

export function canSee(state: GameState, monster: MonsterState): boolean {
  const { player } = state;
  const dx = player.x - monster.x;
  const dz = player.z - monster.z;
  if (Math.hypot(dx, dz) > SIGHT_DISTANCE) return false;
  const angle = angleBetween(monster.facing, Math.atan2(dx, dz));
  return Math.abs(angle) <= SIGHT_HALF_ANGLE && hasClearLine(state, monster.x, monster.z, player.x, player.z);
}

export function canHear(state: GameState, monster: MonsterState): boolean {
  const { player } = state;
  return Math.hypot(player.x - monster.x, player.z - monster.z) <= noiseDistance(state);
}

/** How far away the player can be heard, in tiles. Walls don't stop sound. */
function noiseDistance({ level, player }: GameState): number {
  const inWater = tileAt(level, player.x, player.z) === "~";
  if (player.splash) return 3.2;
  if (player.mode === "run") return inWater ? 3.2 : 2;
  if (player.mode === "walk" && inWater) return 1.8;
  return 0;
}

function chase(state: GameState, monster: MonsterState, goal: Position, dt: number): MonsterState {
  const inWater = tileAt(state.level, monster.x, monster.z) === "~";
  const speed = CHASE_SPEED * (inWater ? CHASE_WATER_SPEED : 1);
  return moveTowards(state, monster, goal, speed * dt, dt) ?? monster;
}

/** Walks to each patrol point in turn, then starts again from the first. */
export function patrol(state: GameState, monster: MonsterState, dt: number): MonsterState {
  const goal = monster.patrol[monster.nextPoint];
  const arrived = Math.hypot(goal[0] - monster.x, goal[1] - monster.z) < 0.03;
  const moved = arrived ? null : moveTowards(state, monster, goal, PATROL_SPEED * dt, dt);
  // Also skip a point that can't be reached, for example behind a closed door.
  return moved ?? { ...monster, nextPoint: (monster.nextPoint + 1) % monster.patrol.length };
}

/** Moves along the shortest path to a point. Returns null if there is no path. */
function moveTowards(
  state: GameState,
  monster: MonsterState,
  goal: Position,
  distance: number,
  dt: number,
): MonsterState | null {
  const path = findPath(
    state,
    [Math.round(monster.x), Math.round(monster.z)],
    [Math.round(goal[0]), Math.round(goal[1])],
  );
  if (!path) return null;

  // Go straight to the goal when it is in this tile or the next one.
  const next = path.length > 1 ? path[0] : goal;
  const dx = next[0] - monster.x;
  const dz = next[1] - monster.z;
  const left = Math.hypot(dx, dz);
  if (left < 0.001) return monster;

  const part = Math.min(1, distance / left); // never step past the point
  return {
    ...monster,
    x: monster.x + dx * part,
    z: monster.z + dz * part,
    facing: turnTowards(monster, next, dt),
  };
}

/** Turns a little towards a point, limited by the turning speed. */
function turnTowards(monster: MonsterState, point: Position, dt: number): number {
  const turn = angleBetween(monster.facing, Math.atan2(point[0] - monster.x, point[1] - monster.z));
  const most = TURN_SPEED * dt;
  return monster.facing + Math.min(most, Math.max(-most, turn));
}

/** The shortest turn from one direction to another, between -180° and 180°. */
function angleBetween(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}
