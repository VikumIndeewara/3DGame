import type { Difficulty } from "../maker/difficulty";
import type { MadeLevel } from "../maker/make";
import { parseLevel, type Level } from "../rules/level";

const LONGEST_WAIT = 180_000; // milliseconds; most levels take less than a minute

/** A level from the server, and how well it turned out. */
export interface NewLevel {
  level: Level;
  /** How often the average bot wins, in percent. */
  winPercent: number;
  result: MadeLevel["result"];
  tries: number;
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
