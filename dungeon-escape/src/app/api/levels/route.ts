import { DIFFICULTIES, type Difficulty } from "../../../maker/difficulty";
import { makeLevel } from "../../../maker/make";
import { INSTRUCTIONS } from "../../../maker/prompt";
import { findWishProblem } from "../../../maker/wish";
import { guessDifficulty } from "../../../server/difficultyModel";
import { createGroq, LLM } from "../../../server/groq";
import { readSavedLevels } from "../../../server/savedLevels";
import type { NewLevel } from "../../requestLevel";

// Makes a level from a wish. Send { "wish": "...", "difficulty": "easy" | "medium" | "hard" }
// to /api/levels. The answer is a NewLevel, with a report of every try, or { "error": "..." } in plain words.
// It can take a minute: the LLM may need several tries.

export async function POST(request: Request): Promise<Response> {
  const body: unknown = await request.json().catch(() => null);
  const { wish, difficulty } = (body ?? {}) as { wish?: unknown; difficulty?: unknown };

  if (typeof wish !== "string") return fail(400, "Describe the dungeon you want.");
  if (!isDifficulty(difficulty)) return fail(400, `Choose a difficulty: ${DIFFICULTIES.join(", ")}.`);
  const problem = findWishProblem(wish);
  if (problem) return fail(400, problem);

  try {
    const made = await makeLevel({
      wish,
      difficulty,
      seed: Math.floor(Math.random() * 1_000_000), // the same wish may give another level
      ask: createGroq(),
      savedLevels: readSavedLevels(),
    });
    const answer: NewLevel = { ...made, guess: guessDifficulty(made.level), llm: { ...LLM, instructions: INSTRUCTIONS } };
    return Response.json(answer);
  } catch (error) {
    // The details are for us, not for visitors.
    console.error("Could not make a level:", error);
    return fail(503, "The level maker is busy or not working right now. Please try again later.");
  }
}

function isDifficulty(value: unknown): value is Difficulty {
  return DIFFICULTIES.some((difficulty) => difficulty === value);
}

function fail(status: number, error: string): Response {
  return Response.json({ error }, { status });
}
