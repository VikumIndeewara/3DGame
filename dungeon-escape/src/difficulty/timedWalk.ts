import { UNLOCK_TIME } from "../rules/items";
import type { Position } from "../rules/level";
import { canHear, canSee, patrol } from "../rules/monster";
import type { GameState } from "../rules/state";
import { SPEED, WATER_SPEED } from "../rules/step";
import { tileAt } from "../rules/tiles";
import { visit } from "./route";

// An imaginary player walks the route once while the monsters patrol and never react.
// Where a monster walks is only half the story: this measures whether it is there, and
// looking, at the moment the player comes past.

const TICK = 0.1; // seconds; rougher than the real game, but much faster
const CLOSE = 1.5; // tiles

export type TimedWalk = ReturnType<typeof takeTimedWalk>;

/** `delay` is how many seconds the player waits before setting off. */
export function takeTimedWalk(start: GameState, route: Position[], delay: number) {
  let state: GameState = { ...start, player: { ...start.player, mode: "walk" } };
  const result = {
    walkSeconds: 0,
    /** Seconds in view, counted once for every monster that sees the player. */
    seenSeconds: 0,
    /** How often the player comes into view. */
    timesSeen: 0,
    heardSeconds: 0,
    closeSeconds: 0,
    closestMonster: 20,
    /** How much of the walk is left when the player is first seen: the part to be chased in. */
    secondsAfterSeen: 0,
  };
  let wasSeen = false;

  const letTimePass = (): void => {
    state = { ...state, monsters: state.monsters.map((monster) => patrol(state, monster, TICK)) };
    const { player, monsters } = state;
    const seenBy = monsters.filter((monster) => canSee(state, monster)).length;
    const distances = monsters.map((monster) => Math.hypot(monster.x - player.x, monster.z - player.z));

    result.walkSeconds += TICK;
    result.seenSeconds += seenBy * TICK;
    result.heardSeconds += monsters.filter((monster) => canHear(state, monster)).length * TICK;
    result.closeSeconds += distances.filter((distance) => distance < CLOSE).length * TICK;
    result.closestMonster = Math.min(result.closestMonster, ...distances);
    if (seenBy > 0 && !wasSeen) result.timesSeen++;
    if (result.timesSeen > 0) result.secondsAfterSeen += TICK;
    wasSeen = seenBy > 0;
  };

  const wait = (seconds: number): void => {
    for (let passed = 0; passed < seconds - TICK / 2; passed += TICK) letTimePass();
  };

  wait(delay);
  for (const tile of route) {
    const isDoor = state.doors.some(({ at, open }) => !open && at[0] === tile[0] && at[1] === tile[1]);
    if (isDoor) {
      wait(UNLOCK_TIME);
      state = visit(state, tile);
    }
    walkTo(tile);
    state = visit(state, tile);
  }
  return result;

  function walkTo([goalX, goalZ]: Position): void {
    for (;;) {
      const { x, z } = state.player;
      const left = Math.hypot(goalX - x, goalZ - z);
      if (left < 0.001) return;
      const speed = SPEED.walk * (tileAt(state.level, x, z) === "~" ? WATER_SPEED : 1);
      const part = Math.min(1, (speed * TICK) / left);
      const player = { ...state.player, x: x + (goalX - x) * part, z: z + (goalZ - z) * part };
      state = { ...state, player };
      letTimePass();
    }
  }
}
