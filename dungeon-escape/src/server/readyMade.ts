import { readFileSync } from "node:fs";
import { playtest } from "../bot/playtest";
import { nameDifficulty, type Difficulty } from "../maker/difficulty";
import { parseLevel, type Level } from "../rules/level";
import { readSavedLevels } from "./savedLevels";

const GAMES = 100;

export interface ReadyMade {
  level: Level;
  /** Measured with the average bot, like for every other level. */
  difficulty: Difficulty;
}

// Remembers results, so that reloading the page while developing stays fast.
const known = new Map<string, Difficulty>();

/** Every level in public/levels, tested by the bot. Runs when the website is built. */
export function testReadyMadeLevels(): ReadyMade[] {
  return readSavedLevels().map((level) => {
    const id = JSON.stringify(level);
    const difficulty = known.get(id) ?? nameDifficulty(Math.round(playtest(level, "average", GAMES).winRate * 100));
    known.set(id, difficulty);
    return { level, difficulty };
  });
}

/** The level that the bot plays behind the main menu. It can't be chosen by players. */
export function readMenuLevel(): Level {
  const result = parseLevel(JSON.parse(readFileSync("data/menu-level.json", "utf8")));
  if (!result.ok) throw new Error(`data/menu-level.json has problems:\n- ${result.errors.join("\n- ")}`);
  return result.level;
}
