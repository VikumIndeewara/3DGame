import { readFileSync } from "node:fs";
import { guessWinRate, type Guess, type ModelDetails, type ModelFile } from "../difficulty/predict";
import type { Level } from "../rules/level";

let model: ModelFile | null = null; // read only once, because the file is large
let details: ModelDetails | null = null;

/** Returns null if the model can't be used. A level is fine without a guess. */
export function guessDifficulty(level: Level): Guess | null {
  try {
    model ??= JSON.parse(readFileSync("model/difficulty.json", "utf8")) as ModelFile;
    details ??= JSON.parse(readFileSync("model/details.json", "utf8")) as ModelDetails;
    return guessWinRate(level, model, details);
  } catch (error) {
    console.error("The difficulty model can't be used:", error);
    return null;
  }
}
