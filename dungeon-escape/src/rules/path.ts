import type { Position } from "./level";
import type { GameState } from "./state";
import { isSolid } from "./tiles";

const NEIGHBOURS: Position[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const NOT_VISITED = -1;

/**
 * Finds a shortest path with breadth-first search: look at all tiles 1 step away,
 * then 2 steps away, and so on, until the goal is found.
 * Returns the tiles to walk through, without `from`, or null if there is no way.
 *
 * Every tile has a number (row * width + column). That is much faster than handling
 * pairs, and the bot needs this function many thousands of times.
 */
export function findPath(state: GameState, from: Position, to: Position): Position[] | null {
  const width = state.level.grid[0].length;
  const start = from[1] * width + from[0];
  const goal = to[1] * width + to[0];

  // For every tile we reach, remember which tile we came from.
  const cameFrom = new Int32Array(width * state.level.grid.length).fill(NOT_VISITED);
  cameFrom[start] = start;
  const queue = [start];

  // The loop also visits tiles that are added to the queue while it runs.
  for (const tile of queue) {
    if (tile === goal) return walkBack(goal, start, cameFrom, width);
    const column = tile % width;
    const row = (tile - column) / width;
    for (const [dx, dz] of NEIGHBOURS) {
      const next = (row + dz) * width + column + dx;
      if (isSolid(state, column + dx, row + dz) || cameFrom[next] !== NOT_VISITED) continue;
      cameFrom[next] = tile;
      queue.push(next);
    }
  }
  return null;
}

/** Follows the "came from" notes from the goal back to the start. */
function walkBack(goal: number, start: number, cameFrom: Int32Array, width: number): Position[] {
  const path: Position[] = [];
  for (let tile = goal; tile !== start; tile = cameFrom[tile]) {
    path.push([tile % width, Math.floor(tile / width)]);
  }
  return path.reverse();
}
