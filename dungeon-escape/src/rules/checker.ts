import type { ColoredItem, Level, Position } from "./level";
import { SIGHT_DISTANCE } from "./monster";
import { findPath } from "./path";
import { createGame, type GameState } from "./state";
import { hasClearLine } from "./tiles";

// Proves that a level can be won, ignoring monsters. parseLevel() has already checked
// the shape of the level; this looks at whether it works as a puzzle.

/** Returns every problem in plain words. An empty list means the level can be won. */
export function checkLevel(level: Level): string[] {
  return [...checkWinnable(level), ...checkMonsterStarts(level)];
}

/**
 * Finds the doors that the player can ignore: the level can still be won when the door is
 * replaced by a wall. Only for levels that can be won. This is not an error in every level,
 * so checkLevel() doesn't report it.
 */
export function findNeedlessDoors(level: Level): ColoredItem[] {
  return level.doors.filter((door) => {
    const [column, row] = door.at;
    const grid = level.grid.map((line, r) => (r === row ? line.slice(0, column) + "#" + line.slice(column + 1) : line));
    const doors = level.doors.filter((other) => other !== door);
    return checkWinnable({ ...level, grid, doors }).length === 0;
  });
}

/**
 * Tries every order of opening doors.
 *
 * The player can always walk back, so the exact position doesn't matter, only which area
 * they can reach. Picking up a key never hurts, so all keys in reach are taken at once.
 * That leaves one real choice: which door to open next.
 */
function checkWinnable(level: Level): string[] {
  const waiting: GameState[] = [takeKeys(createGame(level))];
  const seen = new Set<string>();
  let stuck: GameState | null = null; // the dead end where the most doors were opened

  for (let state = waiting.pop(); state; state = waiting.pop()) {
    if (canReach(state, level.exit)) return [];

    const situation = state.doors.map((door) => (door.open ? "1" : "0")).join("");
    if (seen.has(situation)) continue;
    seen.add(situation);

    const next = doorsToOpen(state);
    for (const index of next) waiting.push(takeKeys(openDoor(state, index)));
    if (next.length === 0 && (!stuck || countOpen(state) > countOpen(stuck))) stuck = state;
  }

  return stuck ? explain(stuck) : [];
}

/** Picks up every key the player can walk to. */
function takeKeys(state: GameState): GameState {
  const taken = state.keys.filter((key) => canReach(state, key.at));
  return {
    ...state,
    keys: state.keys.filter((key) => !taken.includes(key)),
    held: [...state.held, ...taken.map((key) => key.color)],
  };
}

/** The closed doors that the player can walk up to and has a key for. */
function doorsToOpen(state: GameState): number[] {
  return state.doors.flatMap((door, index) => {
    const canOpen = !door.open && state.held.includes(door.color) && canReach(setOpen(state, index), door.at);
    return canOpen ? [index] : [];
  });
}

/** Opens a door and uses up one key of its colour. */
function openDoor(state: GameState, index: number): GameState {
  const usedKey = state.held.indexOf(state.doors[index].color);
  return { ...setOpen(state, index), held: state.held.filter((_, i) => i !== usedKey) };
}

/** The same state with one more door open. */
export function setOpen(state: GameState, index: number): GameState {
  return { ...state, doors: state.doors.map((door, i) => (i === index ? { ...door, open: true } : door)) };
}

function countOpen(state: GameState): number {
  return state.doors.filter((door) => door.open).length;
}

function canReach(state: GameState, to: Position): boolean {
  return findPath(state, state.level.start, to) !== null;
}

/** Says what blocks the exit and each key that is still out of reach. */
function explain(stuck: GameState): string[] {
  return [
    explainBlocked(stuck, "The exit", stuck.level.exit),
    ...stuck.keys.map((key) => explainBlocked(stuck, `The ${key.color} key`, key.at)),
  ];
}

function explainBlocked(state: GameState, label: string, at: Position): string {
  const allOpen: GameState = { ...state, doors: state.doors.map((door) => ({ ...door, open: true })) };
  const path = findPath(allOpen, state.level.start, at);
  const problem = `${label} at ${show(at)} can't be reached from the start`;
  if (!path) return `${problem}, because walls block every way.`;

  // The first closed door on the way is the one that stops the player.
  const doorOn = ([column, row]: Position) =>
    state.doors.find((door) => !door.open && door.at[0] === column && door.at[1] === row);
  const door = path.map(doorOn).find((found) => found !== undefined);
  if (!door) return `${problem}.`;
  return (
    `${problem}, because the ${door.color} door at ${show(door.at)} is in the way ` +
    `and the player can't get a ${door.color} key for it.`
  );
}

/** The player needs a moment to look around, so no monster may start with a view of them. */
function checkMonsterStarts(level: Level): string[] {
  const state = createGame(level);
  const { x, z } = state.player;
  return state.monsters.flatMap((monster, i) => {
    const distance = Math.hypot(monster.x - x, monster.z - z);
    if (distance > SIGHT_DISTANCE || !hasClearLine(state, monster.x, monster.z, x, z)) return [];
    return [
      `Monster number ${i + 1} begins at ${show([monster.x, monster.z])}, where it can see the start at ` +
        `${show(level.start)}. Move it more than ${SIGHT_DISTANCE} tiles away or behind a wall.`,
    ];
  });
}

function show([column, row]: Position): string {
  return `[${column}, ${row}]`;
}
