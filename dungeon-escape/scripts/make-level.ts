import { mkdirSync, writeFileSync } from "node:fs";
import { DIFFICULTIES, type Difficulty } from "../src/maker/difficulty";
import { makeLevel, type Try } from "../src/maker/make";
import { measureWater } from "../src/maker/water";
import { parseLevel, type Level } from "../src/rules/level";
import { createGroq } from "./groq";
import { filesIn, readJson } from "./level-files";
import { showMap } from "./show-map";

// Lets the LLM make a level from a wish:
//   npm run make -- "a flooded cave with two monsters" hard
//
// The level is saved in generated/made/, together with every try, so that you can see how
// it was made.

const FOLDER = "generated/made";

const [wish = "", difficulty = "medium", seed = "1"] = process.argv.slice(2);
if (DIFFICULTIES.includes(difficulty as Difficulty)) {
  await make(difficulty as Difficulty).catch((error: Error) => fail(error.message));
} else {
  fail(`"${difficulty}" is not a difficulty. Use ${DIFFICULTIES.join(", ")}, and put the wish in quotes.`);
}

async function make(difficulty: Difficulty): Promise<void> {
  let count = 0;
  const made = await makeLevel({
    wish,
    difficulty,
    seed: Number(seed),
    ask: createGroq(),
    savedLevels: loadSavedLevels(),
    onTry: (attempt) => showTry(++count, attempt),
  });

  const meaning = {
    right: "The level can be won and fits the wish.",
    close: "The level can be won, but the difficulty or the amount of water is not quite right.",
    saved: "The LLM made no working level, so this is a saved one.",
  };
  showMap(made.level);
  console.log(`${meaning[made.result]} The average bot wins ${made.winPercent}% (${difficulty}), and ${measureWater(made.level)}% is water.`);

  mkdirSync(FOLDER, { recursive: true });
  const name = wish.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/^-|-$/g, "") || "level";
  const file = `${FOLDER}/${name}-${difficulty}`;
  writeFileSync(`${file}.json`, JSON.stringify(made.level, null, 2) + "\n");
  writeFileSync(`${file}.log`, JSON.stringify({ wish, difficulty, seed: Number(seed), ...made }, null, 2) + "\n");
  console.log(`Saved as ${file}.json`);
}

function showTry(number: number, { answer, winPercent, waterPercent, problems }: Try): void {
  const bot = winPercent === null ? "can't be played" : `bot wins ${winPercent}%, ${waterPercent}% water`;
  console.log(`Try ${number}: ${bot}, ${answer.seconds.toFixed(1)} s, ${answer.tokensIn + answer.tokensOut} tokens`);
  for (const problem of problems) console.log(`  - ${problem}`);
}

function loadSavedLevels(): Level[] {
  return filesIn("public/levels").flatMap((file) => {
    const result = parseLevel(readJson(file));
    return result.ok ? [result.level] : [];
  });
}

function fail(message: string): void {
  console.error(message);
  process.exitCode = 1;
}
