import { playtest } from "../bot/playtest";
import type { Level } from "../rules/level";
import { explainDifficulty, pointsOff, type Difficulty } from "./difficulty";
import { drawPlan } from "./draw";
import { parsePlan } from "./plan";
import { askForRepair, describeWish, INSTRUCTIONS } from "./prompt";

// The repair loop: ask the LLM for a plan, draw it, check it, let the bot play it, and send
// every problem back until the level is right. It doesn't know which LLM is used: whoever
// calls it passes in the function that asks.

const MOST_REPAIRS = 3;
const GAMES = 100; // bot games per level
const DRAWINGS = 6; // ways to draw one plan, to get closer to the right difficulty
export const LONGEST_WISH = 300; // characters

export interface Answer {
  text: string;
  seconds: number;
  tokensIn: number;
  tokensOut: number;
}

export type AskLlm = (instructions: string, message: string) => Promise<Answer>;

/** One answer from the LLM and what was wrong with it. */
export interface Try {
  answer: Answer;
  /** Null if the plan has errors. */
  level: Level | null;
  /** Mistakes that make the level unusable. */
  errors: string[];
  /** How often the average bot wins, in percent. Null if the level has errors. */
  winPercent: number | null;
  /** Everything that was sent back, including a wrong difficulty. */
  problems: string[];
}

export interface MadeLevel {
  level: Level;
  winPercent: number;
  /**
   * "right": no problems left. "close": it can be won, but the difficulty is not right.
   * "saved": the LLM never made a working level, so this is one we already had.
   */
  result: "right" | "close" | "saved";
  tries: Try[];
}

export interface Request {
  wish: string;
  difficulty: Difficulty;
  seed: number;
  ask: AskLlm;
  /** Levels to choose from if the LLM fails. */
  savedLevels: Level[];
  /** Called after every try, to show progress. */
  onTry?: (attempt: Try) => void;
}

export async function makeLevel({ wish, difficulty, seed, ask, savedLevels, onTry }: Request): Promise<MadeLevel> {
  if (wish.trim() === "") throw new Error("Describe the dungeon you want.");
  if (wish.length > LONGEST_WISH) throw new Error(`Use at most ${LONGEST_WISH} characters to describe the dungeon.`);

  const request = describeWish(wish.trim(), difficulty);
  const tries: Try[] = [];
  let message = request;

  while (tries.length <= MOST_REPAIRS) {
    let answer: Answer;
    try {
      answer = await ask(INSTRUCTIONS, message);
    } catch (error) {
      // Don't throw away a level that works because a later repair couldn't be asked for.
      if (tries.some((attempt) => attempt.winPercent !== null)) break;
      throw error;
    }
    const attempt = { answer, ...judge(answer.text, difficulty, seed) };
    tries.push(attempt);
    onTry?.(attempt);
    if (attempt.problems.length === 0) break;
    message = askForRepair(request, answer.text, attempt.problems);
  }

  // The best try counts, not the last one: a repair can also make a level worse.
  const working = tries.flatMap(({ level, winPercent }) => (level && winPercent !== null ? [{ level, winPercent }] : []));
  const made = closest(working, difficulty);
  if (made) return { ...made, result: pointsOff(made.winPercent, difficulty) === 0 ? "right" : "close", tries };

  const saved = closest(savedLevels.map((level) => ({ level, winPercent: measure(level) })), difficulty);
  if (!saved) throw new Error("The LLM made no working level, and there are no saved levels to use instead.");
  return { ...saved, result: "saved", tries };
}

/** Checks one answer, from the cheapest test to the most expensive one. */
function judge(text: string, difficulty: Difficulty, seed: number): Omit<Try, "answer"> {
  const broken = (errors: string[]) => ({ level: null, errors, winPercent: null, problems: errors });

  const parsed = parsePlan(readJson(text));
  if (!parsed.ok) return broken(parsed.errors);

  // One plan can be drawn in many ways, with things on other tiles. That changes the
  // difficulty a little and costs no request, so try a few before bothering the LLM.
  const working: { level: Level; winPercent: number }[] = [];
  let firstErrors: string[] = [];
  for (let i = 0; i < DRAWINGS; i++) {
    const { level, errors } = drawPlan(parsed.plan, seed + i);
    if (!level || errors.length > 0) {
      if (firstErrors.length === 0) firstErrors = errors;
      continue;
    }
    const winPercent = measure(level);
    working.push({ level, winPercent });
    if (pointsOff(winPercent, difficulty) === 0) break;
  }

  const best = closest(working, difficulty);
  if (!best) return broken(firstErrors);
  const problem = explainDifficulty(best.winPercent, difficulty);
  return { ...best, errors: [], problems: problem ? [problem] : [] };
}

function measure(level: Level): number {
  return Math.round(playtest(level, "average", GAMES).winRate * 100);
}

function closest<T extends { winPercent: number }>(options: T[], difficulty: Difficulty): T | null {
  const off = (option: T): number => pointsOff(option.winPercent, difficulty);
  return options.reduce<T | null>((best, option) => (!best || off(option) < off(best) ? option : best), null);
}

function readJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
