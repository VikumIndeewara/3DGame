import type { Guess } from "../difficulty/predict";
import type { Difficulty } from "../maker/difficulty";
import type { MadeLevel } from "../maker/make";
import { parseLevel } from "../rules/level";

const LONGEST_WAIT = 180_000; // milliseconds; most levels take less than a minute

/** What the server sends: a level, how it was made, and which LLM made it. */
export interface NewLevel extends MadeLevel {
  /** What our difficulty model expects, without playing the level. Null if it can't be used. */
  guess: Guess | null;
  llm: { service: string; model: string; effort: string; instructions: string };
}

/** Sends a wish to our server. Throws an error in plain words if there is no level. */
export async function requestLevel(wish: string, difficulty: Difficulty): Promise<NewLevel> {
  let response: Response;
  let data;
  try {
    response = await fetch("/api/levels", {
      method: "POST",
      signal: AbortSignal.timeout(LONGEST_WAIT),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wish, difficulty }),
    });
    data = await response.json();
  } catch {
    throw new Error("The server didn't answer. Check your connection and try again.");
  }
  if (!response.ok) throw new Error(data.error ?? "Something went wrong. Please try again.");

  const parsed = parseLevel(data.level);
  if (!parsed.ok) throw new Error("The server sent a broken level. Please try again.");
  return { ...data, level: parsed.level };
}
