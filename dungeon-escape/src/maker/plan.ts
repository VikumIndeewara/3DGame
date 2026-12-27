import { COLORS, type Color } from "../rules/level";

// A plan describes a level as rooms and connections, without any tiles. Language models are
// bad at drawing a map character by character, but good at deciding which rooms there are.
// drawPlan() turns a plan into a real level.

/** Rooms are placed on a small board of squares: columns 0 to 4 and rows 0 to 3. */
export const BOARD_COLUMNS = 5;
export const BOARD_ROWS = 4;

export const SHAPES = ["room", "corridor", "cave"] as const;
export const WATER = ["none", "some", "all"] as const;
/** How much of the whole level the wish wants to be water; "any" if it doesn't say. */
export const WATER_WISHES = ["any", "none", "little", "half", "most"] as const;

export interface Room {
  name: string;
  /** The top left square of the room. */
  column: number;
  row: number;
  /** The size, in squares. */
  wide: number;
  tall: number;
  shape: (typeof SHAPES)[number];
  water: (typeof WATER)[number];
}

/** An opening between two rooms that share a side. */
export interface Connection {
  from: string;
  to: string;
  door: Color | "none";
}

/** Rooms are always referred to by their name. */
export interface Plan {
  name: string;
  waterWish: (typeof WATER_WISHES)[number];
  rooms: Room[];
  connections: Connection[];
  start: string;
  exit: string;
  keys: { color: Color; room: string }[];
  monsters: { patrol: string[] }[];
}

export type PlanResult = { ok: true; plan: Plan } | { ok: false; errors: string[] };

/** Checks unknown data (for example, an answer from the LLM) and turns it into a Plan. */
export function parsePlan(data: unknown): PlanResult {
  // The other checks need every field to be there, so stop early if one is missing.
  const missing = findWrongFields(data);
  if (missing.length > 0) return { ok: false, errors: missing };

  const plan = data as Plan;
  const errors = [
    ...checkRooms(plan.rooms),
    ...checkNames(plan),
    ...checkConnections(plan),
    ...checkColors(plan),
  ];
  if (plan.start === plan.exit) errors.push("The start and the exit are in the same room. Put them far apart.");
  return errors.length > 0 ? { ok: false, errors } : { ok: true, plan };
}

// ---- Is every field there, with the right type? ----

type Test = (value: unknown) => boolean;

const isText: Test = (value) => typeof value === "string" && value.trim() !== "";
const isWhole: Test = (value) => Number.isInteger(value);
const isOneOf = (options: readonly string[]): Test => (value) => options.includes(value as string);
const isTextList: Test = (value) => Array.isArray(value) && value.length > 0 && value.every(isText);

function findWrongFields(data: unknown): string[] {
  if (!isObject(data)) return ["The plan must be a JSON object."];

  const errors: string[] = [];
  const check = (value: unknown, label: string, tests: Record<string, Test>): void => {
    if (!isObject(value)) {
      errors.push(`${label} must be a JSON object.`);
      return;
    }
    for (const [field, test] of Object.entries(tests)) {
      if (!test(value[field])) errors.push(`${label} has a missing or wrong "${field}".`);
    }
  };
  const checkList = (field: string, label: string, tests: Record<string, Test>): void => {
    const list = data[field];
    if (Array.isArray(list)) list.forEach((item, i) => check(item, `${label} number ${i + 1}`, tests));
    else errors.push(`The plan needs a list of ${field}.`);
  };

  check(data, "The plan", {
    name: isText,
    waterWish: isOneOf(WATER_WISHES),
    start: isText,
    exit: isText,
  });
  checkList("rooms", "Room", {
    name: isText,
    column: isWhole,
    row: isWhole,
    wide: isWhole,
    tall: isWhole,
    shape: isOneOf(SHAPES),
    water: isOneOf(WATER),
  });
  checkList("connections", "Connection", { from: isText, to: isText, door: isOneOf(["none", ...COLORS]) });
  checkList("keys", "Key", { color: isOneOf(COLORS), room: isText });
  checkList("monsters", "Monster", { patrol: isTextList });
  return errors;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// ---- Does the plan make sense? ----

/** Every room has its own name, fits on the board and covers no other room. */
function checkRooms(rooms: Room[]): string[] {
  const errors: string[] = [];
  const names = new Set<string>();
  const usedBy = new Map<string, string>(); // which room covers a square

  for (const room of rooms) {
    if (names.has(room.name)) errors.push(`Two rooms are called "${room.name}". Every room needs its own name.`);
    names.add(room.name);

    if (!fitsOnBoard(room)) {
      errors.push(
        `"${room.name}" doesn't fit on the board. Columns go from 0 to ${BOARD_COLUMNS - 1} and rows ` +
          `from 0 to ${BOARD_ROWS - 1}, and the whole room must stay inside.`,
      );
      continue;
    }
    const covered = new Set<string>();
    for (const square of squaresOf(room)) {
      const other = usedBy.get(square);
      if (other === undefined) usedBy.set(square, room.name);
      else covered.add(other);
    }
    for (const other of covered) {
      errors.push(`"${room.name}" and "${other}" cover the same square of the board. Move or shrink one of them.`);
    }
  }
  return errors;
}

function fitsOnBoard({ column, row, wide, tall }: Room): boolean {
  return (
    wide >= 1 && tall >= 1 && column >= 0 && row >= 0 && column + wide <= BOARD_COLUMNS && row + tall <= BOARD_ROWS
  );
}

function squaresOf({ column, row, wide, tall }: Room): string[] {
  return Array.from({ length: wide * tall }, (_, i) => `${column + (i % wide)},${row + Math.floor(i / wide)}`);
}

/** Every room that is mentioned somewhere must exist. */
function checkNames(plan: Plan): string[] {
  const names = new Set(plan.rooms.map((room) => room.name));
  const mentioned: [string, string][] = [
    ["The start", plan.start],
    ["The exit", plan.exit],
    ...plan.connections.flatMap(({ from, to }): [string, string][] => [["A connection", from], ["A connection", to]]),
    ...plan.keys.map(({ color, room }): [string, string] => [`The ${color} key`, room]),
    ...plan.monsters.flatMap(({ patrol }, i) =>
      patrol.map((room): [string, string] => [`Monster number ${i + 1}`, room]),
    ),
  ];
  return mentioned
    .filter(([, room]) => !names.has(room))
    .map(([who, room]) => `${who} uses the room "${room}", which doesn't exist.`);
}

function checkConnections({ rooms, connections }: Plan): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();

  for (const { from, to } of connections) {
    if (from === to) {
      errors.push(`"${from}" is connected to itself.`);
      continue;
    }
    const pair = [from, to].sort().join("\n");
    if (seen.has(pair)) errors.push(`"${from}" and "${to}" are connected twice. Keep only one connection.`);
    seen.add(pair);

    const a = rooms.find((room) => room.name === from);
    const b = rooms.find((room) => room.name === to);
    if (a && b && !shareSide(a, b)) {
      errors.push(
        `"${from}" and "${to}" are connected, but they are not next to each other on the board. ` +
          "Connect only rooms that share a side.",
      );
    }
  }
  return errors;
}

/** Touching only at a corner is not enough. */
function shareSide(a: Room, b: Room): boolean {
  // How many columns and rows the two rooms have in common; 0 means they just touch.
  const columns = Math.min(a.column + a.wide, b.column + b.wide) - Math.max(a.column, b.column);
  const rows = Math.min(a.row + a.tall, b.row + b.tall) - Math.max(a.row, b.row);
  return (columns === 0 && rows > 0) || (rows === 0 && columns > 0);
}

/** One key and one door per color keeps it clear which door a message is about. */
function checkColors({ connections, keys }: Plan): string[] {
  return COLORS.flatMap((color) => {
    const doorCount = connections.filter(({ door }) => door === color).length;
    const keyCount = keys.filter((key) => key.color === color).length;
    if (doorCount === keyCount && doorCount <= 1) return [];
    return [
      `The number of ${color} doors is ${doorCount} and the number of ${color} keys is ${keyCount}. ` +
        "Each color needs exactly 1 door and 1 key, or none.",
    ];
  });
}
