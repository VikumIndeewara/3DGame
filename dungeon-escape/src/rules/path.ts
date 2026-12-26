import type { Position } from "./level";
import type { GameState } from "./state";
import { isSolid } from "./tiles";

const NEIGHBOURS: Position[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * Finds a shortest path with breadth-first search: look at all tiles 1 step away,
 * then 2 steps away, and so on, until the goal is found.
 * Returns the tiles to walk through, without `from`, or null if there is no way.
 */
export function findPath(state: GameState, from: Position, to: Position): Position[] | null {
  const width = state.level.grid[0].length;
  const id = ([column, row]: Position): number => row * width + column;

  // For every tile we reach, remember which tile we came from.
  const cameFrom = new Map<number, Position | null>([[id(from), null]]);
  const queue: Position[] = [from];

  // The loop also visits tiles that are added to the queue while it runs.
  for (const tile of queue) {
    if (id(tile) === id(to)) return walkBack(tile, cameFrom, id);
    for (const [dx, dz] of NEIGHBOURS) {
      const next: Position = [tile[0] + dx, tile[1] + dz];
      if (isSolid(state, next[0], next[1]) || cameFrom.has(id(next))) continue;
      cameFrom.set(id(next), tile);
      queue.push(next);
    }
  }
  return null;
}

/** Follows the "came from" notes from the goal back to the start. */
function walkBack(
  goal: Position,
  cameFrom: Map<number, Position | null>,
  id: (tile: Position) => number,
): Position[] {
  const path: Position[] = [];
  let tile = goal;
  let before = cameFrom.get(id(tile));
  while (before) {
    path.unshift(tile);
    tile = before;
    before = cameFrom.get(id(tile));
  }
  return path;
}
