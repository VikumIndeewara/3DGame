import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { SLOTS, type Choice, type Choices, type Clip, type Move, type Who } from "../render/clips";

// The ready-made movements on the computer of the developer. `npm run movements` fits all of them
// to our characters. data/movements.json says which ones the game uses, and only those go into
// public/models, where the game loads them.

export const MOVES_FOLDER = "generated/movements";
const CHOICES = "data/movements.json";

export interface MoveInfo {
  name: string;
  seconds: number;
  isLoop: boolean;
  /** True if it goes forwards, such as walking. */
  travels: boolean;
}

export function readChoices(): Record<Who, Choices> {
  const file = JSON.parse(readFileSync(CHOICES, "utf8")) as Record<Who, Record<string, string | Choice>>;
  const read = (who: Who): Choices =>
    // A single movement may be written as just its name.
    Object.fromEntries(Object.entries(file[who]).map(([slot, choice]) => [slot, typeof choice === "string" ? { main: choice } : choice]));
  return { explorer: read("explorer"), monster: read("monster") };
}

export function listMoves(who: Who): MoveInfo[] {
  const file = `${MOVES_FOLDER}/${who}/index.json`;
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as MoveInfo[]) : [];
}

/** Returns null if there is no such movement. Only names from the folder are ever opened. */
export function readMove(who: Who, name: string): Clip | null {
  const folder = `${MOVES_FOLDER}/${who}`;
  if (name === "index" || !existsSync(folder) || !readdirSync(folder).includes(`${name}.json`)) return null;
  return JSON.parse(readFileSync(`${folder}/${name}.json`, "utf8")) as Clip;
}

/** Reads all parts of a choice. */
function readParts(who: Who, { start, main, end }: Choice): Move {
  const read = (name: string): Clip => {
    const clip = readMove(who, name);
    if (!clip) throw new Error(`There is no movement called "${name}" for the ${who}.`);
    return clip;
  };
  return { start: start ? read(start) : undefined, main: read(main), end: end ? read(end) : undefined };
}

/** Remembers the choice for one slot. `null` goes back to the movement made in code. */
export function choose(who: Who, slot: string, choice: Choice | null): void {
  const choices = readChoices();
  if (choice === null) delete choices[who][slot];
  else choices[who][slot] = choice;
  writeFileSync(CHOICES, `${JSON.stringify(choices, null, 2)}\n`);
  buildMoves(who);
}

/** Puts the chosen movements into the one file that the game loads. */
export function buildMoves(who: Who): void {
  const choices = readChoices()[who];
  const clips: Record<string, Move> = {};
  for (const slot of Object.keys(SLOTS[who])) {
    const choice = choices[slot];
    if (choice) clips[slot] = readParts(who, choice);
  }
  writeFileSync(`public/models/${who}-moves.json`, JSON.stringify(clips));
}
