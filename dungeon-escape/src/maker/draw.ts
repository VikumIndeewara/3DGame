import { checkLevel, findNeedlessDoors } from "../rules/checker";
import { parseLevel, type Level, type Position } from "../rules/level";
import { findPath } from "../rules/path";
import { createRandom, type Random } from "../rules/random";
import { createGame } from "../rules/state";
import type { Plan } from "./plan";
import { addWater, distance, drawRooms, edgeTiles, openTiles, openWall, pick, placeRooms, sharedWall } from "./shapes";
import type { Area, Grid } from "./shapes";

// Turns a plan into a level and checks it. The drawing itself can't go wrong: rows always
// have the same length and the edge is always closed. What can still be wrong is the idea,
// such as a key behind its own door, and those messages use the names of the rooms.

const FAR_ENOUGH = 9; // steps; being even further from an opening makes no difference

/** An empty list of errors means the level is ready to play. */
export interface Drawing {
  level: Level | null;
  errors: string[];
}

/** The same plan and seed always give the same level. Use parsePlan() first. */
export function drawPlan(plan: Plan, seed: number): Drawing {
  const random = createRandom(seed);
  const areas = placeRooms(plan.rooms);
  const areaOf = (name: string): Area => areas.find((area) => area.room.name === name)!;

  const grid = drawRooms(areas, random);
  const floors = new Map(areas.map((area) => [area, openTiles(grid, area)]));
  const open = (area: Area, wall: Position): void => openWall(grid, floors.get(area)!, area, wall);

  const openings = plan.connections.map(({ from, to }) => {
    const wall = pick(sharedWall(areaOf(from), areaOf(to)), random);
    open(areaOf(from), wall);
    open(areaOf(to), wall);
    return wall;
  });

  // The exit is a hole in the edge of the map, or a tile inside if the room is in the middle.
  const edge = edgeTiles(areaOf(plan.exit), grid);
  const exitInEdge = edge.length > 0 ? pick(edge, random) : null;
  if (exitInEdge) open(areaOf(plan.exit), exitInEdge);

  for (const area of areas) addWater(grid, area, random);

  const place = createPlacer(grid, exitInEdge ? [...openings, exitInEdge] : openings, random);
  const exit = exitInEdge ?? place(areaOf(plan.exit));
  const start = place(areaOf(plan.start));
  const keys = plan.keys.flatMap(({ color, room }) => {
    const at = place(areaOf(room));
    return at ? [{ color, at }] : [];
  });
  if (!exit || !start || keys.length < plan.keys.length) {
    return { level: null, errors: ["Too many things are in one small room. Spread them over more rooms."] };
  }

  const empty: Level = {
    name: plan.name,
    grid: grid.map((row) => row.join("")),
    start,
    exit,
    keys,
    doors: plan.connections.flatMap(({ door }, i) => (door === "none" ? [] : [{ color: door, at: openings[i] }])),
    monsters: [],
  };
  const { monsters, errors } = placeMonsters(plan, empty, (name) => openTiles(grid, areaOf(name)), random);
  const level: Level = { ...empty, monsters };

  const parsed = parseLevel(level);
  const problems = parsed.ok ? checkLevel(level) : parsed.errors;
  errors.push(...problems.map((text) => useRoomNames(text, plan, areas, openings, exit)));
  // Whether a door is needed only means something if the level can be won.
  if (problems.length === 0) {
    errors.push(
      ...findNeedlessDoors(level).map(
        (door) =>
          `The ${door.color} door isn't needed: the player can reach the exit without opening it. Remove the ` +
          "connection that goes around it, or move the door to a connection that every way to the exit must pass.",
      ),
    );
  }
  return { level, errors };
}

/**
 * Returns a function that finds a free tile in a room, far from its openings, so that keys
 * aren't lying in a doorway. It returns null if the room is full.
 */
function createPlacer(grid: Grid, openings: Position[], random: Random): (area: Area) => Position | null {
  const used = new Set<string>();
  const space = (tile: Position): number =>
    Math.min(FAR_ENOUGH, ...openings.map((opening) => distance(tile, opening)));

  return (area) => {
    const free = openTiles(grid, area).filter((tile) => !used.has(String(tile)));
    if (free.length === 0) return null;
    const most = Math.max(...free.map(space));
    const tile = pick(free.filter((other) => space(other) >= most - 1), random);
    used.add(String(tile));
    return tile;
  };
}

/** Turns patrols from room to room into patrols from tile to tile. */
function placeMonsters(
  plan: Plan,
  level: Level,
  tilesOf: (room: string) => Position[],
  random: Random,
): { monsters: Level["monsters"]; errors: string[] } {
  const monsters: Level["monsters"] = [];
  const errors: string[] = [];
  const locked = createGame(level);
  const opened = { ...locked, doors: locked.doors.map((door) => ({ ...door, open: true })) };

  plan.monsters.forEach(({ patrol: rooms }, i) => {
    const label = `Monster number ${i + 1}`;
    // A monster may not begin where it sees the player. The checker decides what that means.
    const hidden = tilesOf(rooms[0]).filter((at) => !startsInView(level, at));
    if (hidden.length === 0) {
      errors.push(`${label} begins in "${rooms[0]}", where it can see the start. Let it begin in another room.`);
      return;
    }

    const begin = pick(hidden, random);
    const patrol = [begin];
    for (const room of rooms.slice(1)) {
      const next = pick(tilesOf(room), random);
      if (findPath(opened, begin, next)) patrol.push(next);
      else errors.push(`${label} can't reach "${room}", because no connections lead there from "${rooms[0]}".`);
    }
    // A monster skips rooms behind a locked door and goes there once the player opens it. If
    // it has nowhere else to go until then, it walks up and down in its first room.
    if (!patrol.slice(1).some((tile) => findPath(locked, begin, tile))) {
      patrol.push(hidden.reduce((best, tile) => (distance(tile, begin) > distance(best, begin) ? tile : best)));
    }
    monsters.push({ patrol });
  });
  return { monsters, errors };
}

function startsInView(level: Level, at: Position): boolean {
  const problemsWith = (monsters: Level["monsters"]): number => checkLevel({ ...level, monsters }).length;
  return problemsWith([{ patrol: [at] }]) > problemsWith([]);
}

/** The LLM never sees the tiles, so "[12, 5]" would mean nothing to it. */
function useRoomNames(text: string, plan: Plan, areas: Area[], openings: Position[], exit: Position): string {
  return text.replace(/\[(\d+), (\d+)\]/g, (tile, column, row) => {
    const [x, y] = [Number(column), Number(row)];
    const isHere = (at: Position): boolean => at[0] === x && at[1] === y;

    const connection = plan.connections[openings.findIndex(isHere)];
    if (connection) return `the connection from "${connection.from}" to "${connection.to}"`;
    if (isHere(exit)) return `the side of "${plan.exit}"`;
    const area = areas.find(({ left, top, right, bottom }) => x >= left && x <= right && y >= top && y <= bottom);
    return area ? `"${area.room.name}"` : tile;
  });
}
