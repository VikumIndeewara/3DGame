import type { Level, Position } from "../rules/level";
import { SIGHT_DISTANCE } from "../rules/monster";
import { findPath } from "../rules/path";
import { createGame, type GameState } from "../rules/state";
import { hasClearLine, isSolid, tileAt } from "../rules/tiles";
import { findWholeRoute } from "./route";
import { takeTimedWalk, type TimedWalk } from "./timedWalk";

// Describes a level in numbers ("features"), so a model can learn how hard it is without
// playing it. Everything is measured from the level alone; no games are played here.

const NEAR = 2; // tiles; a monster this close to the route is hard to avoid
/** Nobody sets off at exactly the same moment, so the timed walk is an average of these. */
const DELAYS = [0, 0.5, 1, 2]; // seconds
const FAR_AWAY = 20; // tiles; used when there is nothing to measure, such as no keys

export type Features = ReturnType<typeof measureLevel>;

export function measureLevel(level: Level) {
  const closed = createGame(level);
  const open: GameState = { ...closed, doors: closed.doors.map((door) => ({ ...door, open: true })) };

  const tiles: Position[] = [];
  level.grid.forEach((line, row) =>
    [...line].forEach((tile, column) => {
      if (tile !== "#") tiles.push([column, row]);
    }),
  );
  const isWater = ([x, z]: Position): boolean => tileAt(level, x, z) === "~";

  const route = findWholeRoute(closed);
  const patrols = level.monsters.map((monster) => findPatrolTiles(open, monster.patrol));
  const patrolTiles = patrols.flat();
  const seenFrom = (tile: Position, patrol: Position[]): boolean =>
    patrol.some((from) => distance(from, tile) <= SIGHT_DISTANCE && hasClearLine(open, ...from, ...tile));

  const walks = DELAYS.map((delay) => takeTimedWalk(closed, route, delay));
  const averageOf = (name: keyof TimedWalk): number =>
    walks.reduce((sum, walk) => sum + walk[name], 0) / walks.length;

  const watchers = route.map((tile) => patrols.filter((patrol) => seenFrom(tile, patrol)).length);

  return {
    width: level.grid[0].length,
    height: level.grid.length,
    openTiles: tiles.length,
    waterShare: share(tiles, isWater),
    /** How much of the map has only one way in and out, so a monster can trap the player there. */
    deadEndShare: findDeadEnds(open, tiles).size / tiles.length,

    doors: level.doors.length,
    keys: level.keys.length,
    /** Steps from the start past every key and door to the exit, as the bot would walk. */
    routeLength: route.length,
    routeWater: route.filter(isWater).length,
    /** How much of the route is a corridor or a doorway, where it is hard to dodge. */
    routeNarrow: share(route, (tile) => countWays(open, tile) <= 2),

    monsters: level.monsters.length,
    patrolLength: patrolTiles.length,
    /** How much of the route at least one monster can see from its patrol. */
    routeSeen: share(watchers, (count) => count > 0),
    /** Steps in view, counted once for every monster that can see them. */
    routeSeenSteps: watchers.reduce((sum, count) => sum + count, 0),
    monstersNearRoute: patrols.filter((patrol) => closest(patrol, route) <= NEAR).length,
    startToMonster: closest([level.start], patrolTiles),
    exitToMonster: closest([level.exit], patrolTiles),
    keyToMonster: closest(level.keys.map((key) => key.at), patrolTiles),
    doorToMonster: closest(level.doors.map((door) => door.at), patrolTiles),

    walkSeconds: averageOf("walkSeconds"),
    seenSeconds: averageOf("seenSeconds"),
    timesSeen: averageOf("timesSeen"),
    heardSeconds: averageOf("heardSeconds"),
    closeSeconds: averageOf("closeSeconds"),
    closestMonster: averageOf("closestMonster"),
    secondsAfterSeen: averageOf("secondsAfterSeen"),
  };
}

/**
 * Blocks each narrow tile in turn. Tiles that are then cut off from the start, while the
 * exit is not, lie in a dead end behind it.
 */
function findDeadEnds(state: GameState, tiles: Position[]): Set<string> {
  const { start, exit } = state.level;
  const deadEnds = new Set<string>();
  for (const blocked of tiles) {
    if (countWays(state, blocked) > 2 || distance(blocked, start) === 0) continue;
    const reached = findReachable(state, start, blocked);
    if (!reached.has(exit.join())) continue;
    for (const tile of tiles) {
      if (distance(tile, blocked) > 0 && !reached.has(tile.join())) deadEnds.add(tile.join());
    }
  }
  return deadEnds;
}

/** Every tile that can be reached from a tile without stepping on the blocked one. */
function findReachable(state: GameState, from: Position, blocked: Position): Set<string> {
  const reached = new Set([from.join()]);
  const queue = [from];
  for (const [x, z] of queue) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next: Position = [x + dx, z + dz];
      if (isSolid(state, ...next) || distance(next, blocked) === 0 || reached.has(next.join())) continue;
      reached.add(next.join());
      queue.push(next);
    }
  }
  return reached;
}

/** Every tile a monster walks over on its rounds. */
function findPatrolTiles(state: GameState, points: Position[]): Position[] {
  const tiles = points.flatMap((point, i) => [
    point,
    ...(findPath(state, point, points[(i + 1) % points.length]) ?? []),
  ]);
  const seen = new Set<string>();
  return tiles.filter((tile) => {
    const isNew = !seen.has(tile.join());
    seen.add(tile.join());
    return isNew;
  });
}

/** How many of the four neighbouring tiles are open. */
function countWays(state: GameState, [x, z]: Position): number {
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dz]) => !isSolid(state, x + dx, z + dz)).length;
}

/** The smallest distance between a tile of one list and a tile of the other. */
function closest(from: Position[], to: Position[]): number {
  return Math.min(FAR_AWAY, ...from.flatMap((a) => to.map((b) => distance(a, b))));
}

function distance(a: Position, b: Position): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/** The part of the items that pass a test, from 0 to 1. */
function share<T>(items: T[], test: (item: T) => boolean): number {
  return items.length === 0 ? 0 : items.filter(test).length / items.length;
}
