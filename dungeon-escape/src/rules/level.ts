// Level types and validation. Pure logic: no Three.js, no DOM, no file loading.

/** A tile position: [column, row], counted from 0. */
export type Position = [number, number];

export const COLORS = ["gold", "blue", "red", "green"] as const;
export type Color = (typeof COLORS)[number];

export interface ColoredItem {
  color: Color;
  at: Position;
}

export interface Monster {
  patrol: Position[];
}

export interface Level {
  name: string;
  /** One string per row: "#" wall, "." floor, "~" water. */
  grid: string[];
  start: Position;
  exit: Position;
  keys: ColoredItem[];
  doors: ColoredItem[];
  monsters: Monster[];
}

/** Either a valid level, or every problem found, in plain words. */
export type ParseResult = { ok: true; level: Level } | { ok: false; errors: string[] };

/** Checks unknown data (for example, parsed JSON) and turns it into a Level. */
export function parseLevel(data: unknown): ParseResult {
  if (!isObject(data)) {
    return { ok: false, errors: ["The level must be a JSON object."] };
  }

  const errors: string[] = [];

  const name = typeof data.name === "string" ? data.name.trim() : "";
  if (name === "") errors.push("The level needs a name.");

  // Positions only make sense on a well-shaped grid, so stop here if it is broken.
  const grid = parseGrid(data.grid, errors);
  if (!grid) return { ok: false, errors };

  const start = parsePosition(data.start, "The start", grid, errors);
  const exit = parsePosition(data.exit, "The exit", grid, errors);
  const keys = parseColoredItems(data.keys, "key", grid, errors);
  const doors = parseColoredItems(data.doors, "door", grid, errors);
  const monsters = parseMonsters(data.monsters, grid, errors);

  checkEdges(grid, exit, errors);
  checkOverlaps(start, exit, keys, doors, errors);

  if (errors.length > 0 || !start || !exit) return { ok: false, errors };
  return { ok: true, level: { name, grid, start, exit, keys, doors, monsters } };
}

function parseGrid(value: unknown, errors: string[]): string[] | null {
  if (!Array.isArray(value) || value.length === 0) {
    errors.push("The grid must be a list of text rows.");
    return null;
  }

  const before = errors.length;
  const rows: string[] = [];
  value.forEach((row: unknown, r) => {
    if (typeof row !== "string" || row === "") {
      errors.push(`Grid row ${r} must be text, such as "#..#".`);
      return;
    }
    rows.push(row);
    [...row].forEach((tile, c) => {
      if (!"#.~".includes(tile)) {
        errors.push(`The tile at [${c}, ${r}] is "${tile}", but only "#", "." and "~" are allowed.`);
      }
    });
  });
  if (errors.length > before) return null;

  const width = rows[0].length;
  rows.forEach((row, r) => {
    if (row.length !== width) {
      errors.push(`Grid row ${r} has ${row.length} tiles, but row 0 has ${width}. All rows must be the same length.`);
    }
  });
  return errors.length > before ? null : rows;
}

/** Checks that a value is [column, row], on the map and not in a wall. */
function parsePosition(value: unknown, label: string, grid: string[], errors: string[]): Position | null {
  if (!Array.isArray(value) || value.length !== 2 || !value.every((n) => Number.isInteger(n))) {
    errors.push(`${label} needs a position of two whole numbers: [column, row].`);
    return null;
  }

  const [column, row] = value as Position;
  if (row < 0 || row >= grid.length || column < 0 || column >= grid[0].length) {
    errors.push(
      `${label} at [${column}, ${row}] is outside the map. ` +
        `Columns go from 0 to ${grid[0].length - 1} and rows from 0 to ${grid.length - 1}.`,
    );
    return null;
  }
  if (grid[row][column] === "#") {
    errors.push(`${label} at [${column}, ${row}] is inside a wall.`);
    return null;
  }
  return [column, row];
}

function parseColoredItems(value: unknown, kind: "key" | "door", grid: string[], errors: string[]): ColoredItem[] {
  if (!Array.isArray(value)) {
    errors.push(`The level needs a list of ${kind}s (it can be empty).`);
    return [];
  }

  const items: ColoredItem[] = [];
  value.forEach((item: unknown, i) => {
    if (!isObject(item)) {
      errors.push(`The ${kind} number ${i + 1} must have a "color" and an "at" position.`);
      return;
    }
    const color = COLORS.find((c) => c === item.color);
    if (!color) {
      errors.push(`The ${kind} number ${i + 1} needs a color from this list: ${COLORS.join(", ")}.`);
    }
    const label = color ? `The ${color} ${kind}` : `The ${kind} number ${i + 1}`;
    const at = parsePosition(item.at, label, grid, errors);
    if (color && at) items.push({ color, at });
  });
  return items;
}

function parseMonsters(value: unknown, grid: string[], errors: string[]): Monster[] {
  if (!Array.isArray(value)) {
    errors.push("The level needs a list of monsters (it can be empty).");
    return [];
  }

  const monsters: Monster[] = [];
  value.forEach((monster: unknown, i) => {
    if (!isObject(monster) || !Array.isArray(monster.patrol) || monster.patrol.length === 0) {
      errors.push(`Monster number ${i + 1} needs a "patrol" list with at least one position.`);
      return;
    }
    const patrol: Position[] = [];
    monster.patrol.forEach((point: unknown, p) => {
      const at = parsePosition(point, `Patrol point ${p + 1} of monster number ${i + 1}`, grid, errors);
      if (at) patrol.push(at);
    });
    monsters.push({ patrol });
  });
  return monsters;
}

/** Every edge tile must be a wall, except the exit. */
function checkEdges(grid: string[], exit: Position | null, errors: string[]): void {
  grid.forEach((line, row) => {
    [...line].forEach((tile, column) => {
      const onEdge = row === 0 || row === grid.length - 1 || column === 0 || column === line.length - 1;
      const isExit = exit !== null && exit[0] === column && exit[1] === row;
      if (onEdge && !isExit && tile !== "#") {
        errors.push(`The edge tile at [${column}, ${row}] must be a wall. Only the exit can be open on the edge.`);
      }
    });
  });
}

/** The start, exit, keys and doors each need their own tile. */
function checkOverlaps(
  start: Position | null,
  exit: Position | null,
  keys: ColoredItem[],
  doors: ColoredItem[],
  errors: string[],
): void {
  const things: { label: string; at: Position }[] = [];
  if (start) things.push({ label: "start", at: start });
  if (exit) things.push({ label: "exit", at: exit });
  for (const key of keys) things.push({ label: `${key.color} key`, at: key.at });
  for (const door of doors) things.push({ label: `${door.color} door`, at: door.at });

  const usedBy = new Map<string, string>();
  for (const { label, at } of things) {
    const tile = `[${at[0]}, ${at[1]}]`;
    const other = usedBy.get(tile);
    if (other) errors.push(`The ${label} and the ${other} are both at ${tile}. Each needs its own tile.`);
    else usedBy.set(tile, label);
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
