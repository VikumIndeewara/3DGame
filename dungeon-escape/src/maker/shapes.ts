import type { Position } from "../rules/level";
import type { Random } from "../rules/random";
import type { Room } from "./plan";

// Turns the rooms of a plan into tiles.

/** The map while it is being drawn: grid[row][column]. */
export type Grid = string[][];

// One square of the board is 4 x 3 tiles, plus one tile of wall between neighbours.
const SQUARE_WIDTH = 5;
const SQUARE_HEIGHT = 4;
const SMALLEST_CAVE = 0.65; // the part of a cave that always stays open

/** A room with its place on the map: its first and last column and row of tiles. */
export interface Area {
  room: Room;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Gives every room its place. Empty board columns and rows at the top left are skipped. */
export function placeRooms(rooms: Room[]): Area[] {
  const firstColumn = Math.min(...rooms.map((room) => room.column));
  const firstRow = Math.min(...rooms.map((room) => room.row));
  return rooms.map((room) => {
    const left = 1 + (room.column - firstColumn) * SQUARE_WIDTH;
    const top = 1 + (room.row - firstRow) * SQUARE_HEIGHT;
    return {
      room,
      left,
      top,
      right: left + room.wide * SQUARE_WIDTH - 2,
      bottom: top + room.tall * SQUARE_HEIGHT - 2,
    };
  });
}

/** Draws every room in a map full of walls. Nothing is connected yet. */
export function drawRooms(areas: Area[], random: Random): Grid {
  const width = Math.max(...areas.map((area) => area.right)) + 2;
  const height = Math.max(...areas.map((area) => area.bottom)) + 2;
  const grid: Grid = Array.from({ length: height }, () => Array<string>(width).fill("#"));

  for (const area of areas) {
    const tiles = allTiles(area);
    const shapes = { room: () => tiles, corridor: () => corridor(area, tiles), cave: () => cave(tiles, random) };
    for (const [x, y] of shapes[area.room.shape]()) grid[y][x] = ".";
  }
  return grid;
}

/** A path of one tile wide through the middle, along the longest side. */
function corridor(area: Area, tiles: Position[]): Position[] {
  const isFlat = area.right - area.left >= area.bottom - area.top;
  const middle = isFlat ? Math.floor((area.top + area.bottom) / 2) : Math.floor((area.left + area.right) / 2);
  return tiles.filter(([x, y]) => (isFlat ? y : x) === middle);
}

/** Turns random tiles back into wall, but never cuts the cave in two. */
function cave(tiles: Position[], random: Random): Position[] {
  let open = tiles;
  for (let i = 0; i < tiles.length / 2; i++) {
    const closed = Math.floor(random() * open.length);
    const next = open.filter((_, n) => n !== closed);
    if (next.length > tiles.length * SMALLEST_CAVE && isOnePiece(next)) open = next;
  }
  return open;
}

/** Starts at one tile, spreads to its neighbours, and checks that every tile was reached. */
function isOnePiece(tiles: Position[]): boolean {
  const notReached = new Set(tiles.map(String));
  const queue = [tiles[0]];
  notReached.delete(String(tiles[0]));
  for (const [x, y] of queue) {
    const neighbours: Position[] = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]];
    queue.push(...neighbours.filter((tile) => notReached.delete(String(tile))));
  }
  return notReached.size === 0;
}

/** The wall tiles between two neighbours, where an opening can be made. */
export function sharedWall(a: Area, b: Area): Position[] {
  const left = Math.max(a.left, b.left);
  const right = Math.min(a.right, b.right);
  const top = Math.max(a.top, b.top);
  const bottom = Math.min(a.bottom, b.bottom);
  // Side by side: they have no column in common, and the wall is the one between them.
  if (left > right) return range(top, bottom).map((y) => [right + 1, y]);
  return range(left, right).map((x) => [x, bottom + 1]);
}

/** The tiles on the edge of the map that touch this room. None if the room is in the middle. */
export function edgeTiles(area: Area, grid: Grid): Position[] {
  const lastColumn = grid[0].length - 1;
  const lastRow = grid.length - 1;
  const tiles: Position[] = [];
  for (const y of range(area.top, area.bottom)) {
    if (area.left === 1) tiles.push([0, y]);
    if (area.right === lastColumn - 1) tiles.push([lastColumn, y]);
  }
  for (const x of range(area.left, area.right)) {
    if (area.top === 1) tiles.push([x, 0]);
    if (area.bottom === lastRow - 1) tiles.push([x, lastRow]);
  }
  return tiles;
}

/**
 * Opens a wall tile next to a room and digs from there to the nearest floor of the room,
 * because a corridor or cave may not reach the side. `floor` is the room's own shape,
 * before any digging.
 */
export function openWall(grid: Grid, floor: Position[], area: Area, wall: Position): void {
  grid[wall[1]][wall[0]] = ".";
  let x = clamp(wall[0], area.left, area.right);
  let y = clamp(wall[1], area.top, area.bottom);
  const [goalX, goalY] = nearest(floor, [x, y]);

  grid[y][x] = ".";
  while (x !== goalX) {
    x += Math.sign(goalX - x);
    grid[y][x] = ".";
  }
  while (y !== goalY) {
    y += Math.sign(goalY - y);
    grid[y][x] = ".";
  }
}

/** Fills all of a room with water, or the half around a random tile. */
export function addWater(grid: Grid, area: Area, random: Random): void {
  if (area.room.water === "none") return;
  const tiles = openTiles(grid, area);
  const middle = pick(tiles, random);
  const byDistance = [...tiles].sort((a, b) => distance(a, middle) - distance(b, middle));
  const wet = area.room.water === "all" ? tiles : byDistance.slice(0, Math.ceil(tiles.length / 2));
  for (const [x, y] of wet) grid[y][x] = "~";
}

/** The floor and water tiles of a room. */
export function openTiles(grid: Grid, area: Area): Position[] {
  return allTiles(area).filter(([x, y]) => grid[y][x] !== "#");
}

function allTiles({ left, top, right, bottom }: Area): Position[] {
  return range(top, bottom).flatMap((y) => range(left, right).map((x): Position => [x, y]));
}

function nearest(tiles: Position[], to: Position): Position {
  return tiles.reduce((best, tile) => (distance(tile, to) < distance(best, to) ? tile : best));
}

/** Steps between two tiles, ignoring walls. */
export function distance(a: Position, b: Position): number {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
}

export function pick<T>(list: T[], random: Random): T {
  return list[Math.floor(random() * list.length)];
}

function range(first: number, last: number): number[] {
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}
