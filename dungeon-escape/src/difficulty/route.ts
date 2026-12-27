import { findRoute } from "../bot/bot";
import type { Position } from "../rules/level";
import type { GameState } from "../rules/state";

/** Walks from key to door to exit without monsters, and returns every tile on the way. */
export function findWholeRoute(start: GameState): Position[] {
  let state = start;
  let at = start.level.start;
  const route: Position[] = [];

  // Each leg ends at a key, a door or the exit, so there can't be more legs than that.
  const mostLegs = start.keys.length + start.doors.length + 1;
  for (let leg = 0; leg < mostLegs; leg++) {
    for (const tile of findRoute(state, at)) {
      route.push(tile);
      state = visit(state, tile);
      at = tile;
    }
  }
  return route;
}

/** Takes the key or opens the door on this tile, if there is one. */
export function visit(state: GameState, tile: Position): GameState {
  const isHere = ({ at }: { at: Position }): boolean => at[0] === tile[0] && at[1] === tile[1];

  const key = state.keys.find(isHere);
  if (key) {
    return { ...state, keys: state.keys.filter((other) => other !== key), held: [...state.held, key.color] };
  }
  const door = state.doors.find((other) => !other.open && isHere(other));
  if (!door) return state;
  const usedKey = state.held.indexOf(door.color);
  return {
    ...state,
    doors: state.doors.map((other) => (other === door ? { ...other, open: true } : other)),
    held: state.held.filter((_, i) => i !== usedKey),
  };
}
