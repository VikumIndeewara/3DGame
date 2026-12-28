import { readFileSync } from "node:fs";
import { listFiles } from "../listFiles";
import { parseLevel, type Level } from "../rules/level";

/** The levels in public/levels, to fall back on if the LLM fails. Skips broken files. */
export function readSavedLevels(): Level[] {
  return listFiles("levels", /\.json$/i).flatMap((file) => {
    try {
      const result = parseLevel(JSON.parse(readFileSync(`public/levels/${file}`, "utf8")));
      return result.ok ? [result.level] : [];
    } catch {
      return []; // not valid JSON
    }
  });
}
