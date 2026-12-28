import { playtest } from "../bot/playtest";
import type { Level } from "../rules/level";
import { explainDifficulty, pointsOff, type Difficulty } from "./difficulty";
import { drawPlan } from "./draw";
import { parsePlan, type Plan } from "./plan";
import { askForRepair, describeWish, INSTRUCTIONS } from "./prompt";
import { explainWater, measureWater, waterPointsOff } from "./water";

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

/** A level that can be won, and how well it fits the wish. */
interface Candidate {
  level: Level;
  winPercent: number;
  waterPercent: number;
  /** Points that the difficulty and the amount of water are off. 0 is a perfect fit. */
  pointsOff: number;
}

/** One answer from the LLM and what was wrong with it. */
export interface Try {
  answer: Answer;
  /** Null if the plan has errors. */
  level: Level | null;
  /** Mistakes that make the level unusable. */
  errors: string[];
  /** How often the average bot wins, in percent. Null if the level has errors. */
  winPercent: number | null;
  /** How much of the level is water, in percent. Null if the level has errors. */
  waterPercent: number | null;
  /** Everything that was sent back, including a wrong difficulty or amount of water. */
  problems: string[];
}

export interface MadeLevel {
  level: Level;
  winPercent: number;
  /**
   * "right": no problems left. "close": it can be won, but the difficulty or the water is off.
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

/** Says what is wrong with a wish, before it costs a request. Returns null if it is fine. */
export function findWishProblem(wish: string): string | null {
  if (wish.trim() === "") return "Describe the dungeon you want.";
  if (wish.length > LONGEST_WISH) return `Use at most ${LONGEST_WISH} characters to describe the dungeon.`;
  return null;
}

export async function makeLevel({ wish, difficulty, seed, ask, savedLevels, onTry }: Request): Promise<MadeLevel> {
  const problem = findWishProblem(wish);
  if (problem) throw new Error(problem);

  const request = describeWish(wish.trim(), difficulty);
  const tries: Try[] = [];
  let message = request;
  let best: Candidate | null = null; // a repair can also make a level worse, so keep the best
  let waterWish: Plan["waterWish"] | null = null;

  while (tries.length <= MOST_REPAIRS) {
    let answer: Answer;
    try {
      answer = await ask(INSTRUCTIONS, message);
    } catch (error) {
      // Don't throw away a level that works because a later repair couldn't be asked for.
      if (best) break;
      throw error;
    }
    const parsed = parsePlan(readJson(answer.text));
    // The first plan decides how much water the wish means. Otherwise the LLM could "repair"
    // the level by changing its mind about the wish.
    if (parsed.ok) waterWish ??= parsed.plan.waterWish;
    const { candidate, errors } =
      parsed.ok && waterWish
        ? drawBest(parsed.plan, difficulty, waterWish, seed)
        : { candidate: null, errors: parsed.ok ? [] : parsed.errors };

    const attempt: Try = {
      answer,
      level: candidate?.level ?? null,
      errors,
      winPercent: candidate?.winPercent ?? null,
      waterPercent: candidate?.waterPercent ?? null,
      problems: candidate && waterWish ? findMismatches(candidate, difficulty, waterWish) : errors,
    };
    tries.push(attempt);
    best = closest([best, candidate]);
    onTry?.(attempt);
    if (attempt.problems.length === 0) break;
    message = askForRepair(request, answer.text, attempt.problems);
  }

  if (best) {
    return { level: best.level, winPercent: best.winPercent, result: best.pointsOff === 0 ? "right" : "close", tries };
  }
  const saved = closest(savedLevels.map((level) => measure(level, difficulty, waterWish ?? "any")));
  if (!saved) throw new Error("The LLM made no working level, and there are no saved levels to use instead.");
  return { level: saved.level, winPercent: saved.winPercent, result: "saved", tries };
}

/**
 * One plan can be drawn in many ways, with things on other tiles. That changes the difficulty
 * a little and costs no request, so try a few drawings and keep the one that fits best.
 */
function drawBest(
  plan: Plan,
  difficulty: Difficulty,
  waterWish: Plan["waterWish"],
  seed: number,
): { candidate: Candidate | null; errors: string[] } {
  let candidate: Candidate | null = null;
  let firstErrors: string[] = [];
  for (let i = 0; i < DRAWINGS && candidate?.pointsOff !== 0; i++) {
    const { level, errors } = drawPlan(plan, seed + i);
    if (level && errors.length === 0) candidate = closest([candidate, measure(level, difficulty, waterWish)]);
    else if (firstErrors.length === 0) firstErrors = errors;
  }
  return { candidate, errors: candidate ? [] : firstErrors };
}

function measure(level: Level, difficulty: Difficulty, waterWish: Plan["waterWish"]): Candidate {
  const winPercent = Math.round(playtest(level, "average", GAMES).winRate * 100);
  const waterPercent = measureWater(level);
  const off = pointsOff(winPercent, difficulty) + waterPointsOff(waterPercent, waterWish);
  return { level, winPercent, waterPercent, pointsOff: off };
}

/** What doesn't fit the wish, although the level can be won. */
function findMismatches(level: Candidate, difficulty: Difficulty, waterWish: Plan["waterWish"]): string[] {
  const problems = [explainDifficulty(level.winPercent, difficulty), explainWater(level.waterPercent, waterWish)];
  return problems.filter((problem) => problem !== null);
}

function closest(options: (Candidate | null)[]): Candidate | null {
  return options.reduce((best, option) => (option && (!best || option.pointsOff < best.pointsOff) ? option : best), null);
}

function readJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
