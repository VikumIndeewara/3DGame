import { checkLevel } from "../rules/checker";
import { COLORS, parseLevel, type ColoredItem, type Level, type Position } from "../rules/level";
import { findPath } from "../rules/path";
import { createRandom, type Random } from "../rules/random";
import { createGame } from "../rules/state";

// Makes random levels for testing and for training the difficulty model.
// The plan: split the map into rooms, add details, place things, then let the checker
// decide. A level that can't be won is thrown away and a new one is tried.

const MAX_TRIES = 2000;
const SMALLEST_ROOM = 3; // tiles, in both directions
const SHORTEST_ROUTE = 10; // steps from the start to the exit, ignoring doors

/** Chosen once per level, so that levels which are harder to make are not made less often. */
interface Wishes {
  doors: number;
  monsters: number;
  /** From 0 to 1: how likely a monster is to guard a key, a door or the exit. */
  danger: number;
}

/** An area of open tiles, including its first and last column and row. */
interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Makes a level that parseLevel() and checkLevel() both accept. Same seed, same level. */
export function generateLevel(seed: number): Level {
  const random = createRandom(seed);
  // Without monsters every level is easy, so there is always one. The square root makes high
  // danger more common, because most levels would be too easy otherwise.
  const wishes: Wishes = { doors: between(random, 0, 3), monsters: between(random, 1, 5), danger: Math.sqrt(random()) };
  for (let i = 0; i < MAX_TRIES; i++) {
    const draft = createDraft(random, wishes, `Random level ${seed}`);
    if (!draft) continue;
    const result = parseLevel(draft);
    if (result.ok && isInteresting(result.level) && checkLevel(result.level).length === 0) return result.level;
  }
  throw new Error(`No level found for seed ${seed}.`);
}

function createDraft(random: Random, wishes: Wishes, name: string): Level | null {
  const width = between(random, 13, 22);
  const height = between(random, 9, 16);
  const tiles = Array.from({ length: height }, (_, row) =>
    Array.from({ length: width }, (_, column) =>
      row === 0 || column === 0 || row === height - 1 || column === width - 1 ? "#" : ".",
    ),
  );

  const openings: Position[] = [];
  const rooms = split(tiles, { left: 1, top: 1, right: width - 2, bottom: height - 2 }, openings, random);
  for (const room of rooms) addDetails(tiles, room, random);
  for (const [column, row] of openings) tiles[row][column] = ".";

  const exit = pick(random, edgeTiles(tiles));
  if (!exit) return null;

  // Everything else goes on its own open tile, and never in an opening between rooms.
  const free: Position[] = [];
  tiles.forEach((line, row) =>
    line.forEach((tile, column) => {
      if (tile !== "#" && !openings.some((opening) => isSame(opening, [column, row]))) free.push([column, row]);
    }),
  );
  const takeFree = (): Position => free.splice(Math.floor(random() * free.length), 1)[0];

  if (openings.length < wishes.doors || free.length < 25) return null;
  const doors: ColoredItem[] = [];
  const keys: ColoredItem[] = [];
  for (let i = 0; i < wishes.doors; i++) {
    const at = openings.splice(Math.floor(random() * openings.length), 1)[0];
    doors.push({ color: COLORS[i], at });
    keys.push({ color: COLORS[i], at: takeFree() });
  }

  const start = takeFree();
  const important = [exit, ...keys.map((key) => key.at), ...doors.map((door) => door.at)];
  const monsters = Array.from({ length: wishes.monsters }, () => {
    const guarded = random() < wishes.danger ? pick(random, important) : undefined;
    return { patrol: createPatrol(random, free, guarded) };
  });
  tiles[exit[1]][exit[0]] = ".";
  return { name, grid: tiles.map((line) => line.join("")), start, exit, keys, doors, monsters };
}

/** Two or three points: close to the guarded place or, without one, anywhere. */
function createPatrol(random: Random, free: Position[], guarded: Position | undefined): Position[] {
  const near = guarded ? free.filter((tile) => Math.hypot(tile[0] - guarded[0], tile[1] - guarded[1]) < 4) : [];
  const choices = near.length > 0 ? near : free;
  return Array.from({ length: between(random, 2, 3) }, () => choices[Math.floor(random() * choices.length)]);
}

/**
 * Splits an area with a wall that has one opening, then splits both halves the same way.
 * One opening per wall means that every room can be reached.
 */
function split(tiles: string[][], area: Area, openings: Position[], random: Random): Area[] {
  const { left, top, right, bottom } = area;
  const columns = right - left + 1;
  const rows = bottom - top + 1;
  const isUpright = columns >= rows; // cut across the longer side
  const length = isUpright ? columns : rows;
  const isSmall = length < SMALLEST_ROOM * 2 + 1;
  if (isSmall || (length < 9 && random() < 0.4)) return [area];

  // The wall must not end at an opening, or it would close it.
  const places: number[] = [];
  const first = (isUpright ? left : top) + SMALLEST_ROOM;
  const last = (isUpright ? right : bottom) - SMALLEST_ROOM;
  for (let at = first; at <= last; at++) {
    const ends: Position[] = isUpright ? [[at, top - 1], [at, bottom + 1]] : [[left - 1, at], [right + 1, at]];
    if (!openings.some((opening) => ends.some((end) => isSame(opening, end)))) places.push(at);
  }
  const wall = pick(random, places);
  if (wall === undefined) return [area];

  const wallTiles: Position[] = [];
  if (isUpright) for (let row = top; row <= bottom; row++) wallTiles.push([wall, row]);
  else for (let column = left; column <= right; column++) wallTiles.push([column, wall]);
  for (const [column, row] of wallTiles) tiles[row][column] = "#";
  openings.push(wallTiles[Math.floor(random() * wallTiles.length)]);

  const halves: Area[] = isUpright
    ? [{ ...area, right: wall - 1 }, { ...area, left: wall + 1 }]
    : [{ ...area, bottom: wall - 1 }, { ...area, top: wall + 1 }];
  return halves.flatMap((half) => split(tiles, half, openings, random));
}

/** Fills part of a room with water, and sometimes adds a pillar to hide behind. */
function addDetails(tiles: string[][], room: Area, random: Random): void {
  if (random() < 0.4) {
    const left = between(random, room.left, room.right);
    const top = between(random, room.top, room.bottom);
    const right = Math.min(room.right, left + between(random, 1, 5));
    const bottom = Math.min(room.bottom, top + between(random, 1, 5));
    for (let row = top; row <= bottom; row++) {
      for (let column = left; column <= right; column++) tiles[row][column] = "~";
    }
  }
  // Keep a gap to the walls, so a pillar never blocks the way.
  const hasSpace = room.right - room.left >= 4 && room.bottom - room.top >= 4;
  if (hasSpace && random() < 0.6) {
    tiles[between(random, room.top + 1, room.bottom - 1)][between(random, room.left + 1, room.right - 1)] = "#";
  }
}

/** Edge tiles (not corners) with open ground next to them: the places for an exit. */
function edgeTiles(tiles: string[][]): Position[] {
  const lastRow = tiles.length - 1;
  const lastColumn = tiles[0].length - 1;
  const places: Position[] = [];
  for (let column = 1; column < lastColumn; column++) {
    if (tiles[1][column] !== "#") places.push([column, 0]);
    if (tiles[lastRow - 1][column] !== "#") places.push([column, lastRow]);
  }
  for (let row = 1; row < lastRow; row++) {
    if (tiles[row][1] !== "#") places.push([0, row]);
    if (tiles[row][lastColumn - 1] !== "#") places.push([lastColumn, row]);
  }
  return places;
}

/** Not too short, and if there are doors, at least one must be in the way of the exit. */
function isInteresting(level: Level): boolean {
  const state = createGame(level);
  const allOpen = { ...state, doors: state.doors.map((door) => ({ ...door, open: true })) };
  const route = findPath(allOpen, level.start, level.exit);
  if (!route || route.length < SHORTEST_ROUTE) return false;
  return level.doors.length === 0 || findPath(state, level.start, level.exit) === null;
}

/** A whole number from `low` to `high`, both included. */
function between(random: Random, low: number, high: number): number {
  return low + Math.floor(random() * (high - low + 1));
}

function pick<T>(random: Random, items: T[]): T | undefined {
  return items[Math.floor(random() * items.length)];
}

function isSame(a: Position, b: Position): boolean {
  return a[0] === b[0] && a[1] === b[1];
}
