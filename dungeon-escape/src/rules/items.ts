import type { Color } from "./level";
import type { GameState, Input, Player } from "./state";

// Picking up keys and unlocking doors.

/** Seconds to hold "use" before a door unlocks. */
export const UNLOCK_TIME = 0.75;

/** How close the player must be to the middle of the tile, in tiles. */
const KEY_REACH = 0.9;
const DOOR_REACH = 1.1;

/** The thing the player could use right now. `index` is its place in the state's list. */
export type Target =
  | { kind: "key"; index: number; color: Color }
  | { kind: "door"; index: number; color: Color; hasKey: boolean };

/** Finds the nearest key in reach or, if there is none, the nearest closed door. */
export function findTarget(state: GameState): Target | null {
  const key = nearest(state.player, state.keys, KEY_REACH, () => true);
  if (key !== -1) return { kind: "key", index: key, color: state.keys[key].color };

  const door = nearest(state.player, state.doors, DOOR_REACH, (d) => !d.open);
  if (door === -1) return null;
  const { color } = state.doors[door];
  return { kind: "door", index: door, color, hasKey: state.held.includes(color) };
}

/** Handles the "use" button for one tick. */
export function stepItems(state: GameState, input: Input, dt: number): GameState {
  const target = input.use ? findTarget(state) : null;

  if (target?.kind === "key") {
    return {
      ...state,
      keys: state.keys.filter((_, i) => i !== target.index),
      held: [...state.held, target.color],
      unlocking: null,
    };
  }

  if (target?.kind === "door" && target.hasKey) {
    // Continue only if it is the same door as in the last tick.
    const before = state.unlocking?.door === target.index ? state.unlocking.seconds : 0;
    const seconds = before + dt;
    if (seconds < UNLOCK_TIME) return { ...state, unlocking: { door: target.index, seconds } };

    // The door opens for good, and one key of that colour is used up.
    const usedKey = state.held.indexOf(target.color);
    return {
      ...state,
      doors: state.doors.map((door, i) => (i === target.index ? { ...door, open: true } : door)),
      held: state.held.filter((_, i) => i !== usedKey),
      unlocking: null,
    };
  }

  // Letting go or walking away starts the unlocking again from zero.
  return state.unlocking ? { ...state, unlocking: null } : state;
}

/** The index of the closest matching item within reach, or -1. */
function nearest<T extends { at: [number, number] }>(
  player: Player,
  items: T[],
  reach: number,
  matches: (item: T) => boolean,
): number {
  let best = -1;
  let bestDistance = reach;
  items.forEach((item, i) => {
    const distance = Math.hypot(item.at[0] - player.x, item.at[1] - player.z);
    if (matches(item) && distance <= bestDistance) {
      best = i;
      bestDistance = distance;
    }
  });
  return best;
}
