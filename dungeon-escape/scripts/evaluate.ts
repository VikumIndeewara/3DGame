import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { LONGEST_WISH } from "../src/maker/wish";
import type { Difficulty } from "../src/maker/difficulty";
import { makeLevel, type MadeLevel } from "../src/maker/make";
import { INSTRUCTIONS, PLAN_SCHEMA } from "../src/maker/prompt";
import { createGroq, LLM } from "../src/server/groq";
import { readSavedLevels } from "../src/server/savedLevels";
import { showReport } from "./evaluation-report";
import { readJson } from "./level-files";

// The 100-wish test: makes a level for every wish in wishes.json and measures how good the
// levels are on the first try and after repair.
//   npm run evaluate             make levels until today's requests are used up
//   npm run evaluate -- report   only show the results so far
//
// Every finished level is saved right away, so it can be stopped (Ctrl+C) and continued.

const RESULTS = "data/evaluation.jsonl"; // one JSON object per line
const KEEP_FREE = 10; // requests per day to leave for other things
const MOST_PER_LEVEL = 4; // one try and three repairs
const MOST_PER_RUN = 90; // in case Groq doesn't say how many are left

/** `expect` holds only what the wish clearly asks for, so that we can check it. */
export interface Wish {
  difficulty: Difficulty;
  wish: string;
  expect: { doors?: number; monsters?: number; water?: "none" | "little" | "half" | "most" };
}

export interface Result extends Wish, MadeLevel {
  /** The place in wishes.json, counted from 1. */
  number: number;
  /** From the wish to the finished level, including waiting for Groq's limit per minute. */
  seconds: number;
  /** Requests to Groq, including the ones it turned away. */
  requests: number;
  /** Changes when the wishes, the prompt or the model change. */
  version: string;
}

const wishes = readJson("scripts/wishes.json") as Wish[];
// Changing the wishes or the prompt halfway would make the test unfair.
const version = createHash("sha256")
  .update(JSON.stringify([wishes, INSTRUCTIONS, PLAN_SCHEMA, LLM]))
  .digest("hex")
  .slice(0, 12);

const results = readResults();
if (results.some((result) => result.version !== version)) {
  console.error(`The wishes, the prompt or the model changed since the test began. Undo that, or delete ${RESULTS} to start again.`);
  process.exitCode = 1;
} else {
  if (process.argv[2] !== "report") await run();
  showReport(results, wishes.length);
}

async function run(): Promise<void> {
  const tooLong = wishes.find(({ wish }) => wish.length > LONGEST_WISH);
  if (tooLong) throw new Error(`This wish is too long: ${tooLong.wish}`);

  let requests = 0;
  let left = Infinity; // requests that Groq still allows today
  const savedLevels = readSavedLevels();

  for (const [i, wish] of wishes.entries()) {
    const number = i + 1;
    if (results.some((result) => result.number === number)) continue;
    if (left < KEEP_FREE + MOST_PER_LEVEL || requests > MOST_PER_RUN - MOST_PER_LEVEL) {
      console.log("Today's requests are used up. Run this command again tomorrow.\n");
      return;
    }

    const started = Date.now();
    const before = requests;
    const ask = createGroq((requestsLeft) => {
      requests++;
      left = requestsLeft ?? left;
    });
    let made: MadeLevel;
    try {
      made = await makeLevel({ wish: wish.wish, difficulty: wish.difficulty, seed: number, ask, savedLevels });
    } catch (error) {
      console.log(`Stopped at wish ${number}: ${(error as Error).message}\n`);
      return;
    }
    // Groq stopped answering before all repairs were used. That level would count as worse
    // than it is, so leave it out and make it again next time.
    if (made.result !== "right" && made.tries.length < MOST_PER_LEVEL) {
      console.log(`Stopped at wish ${number}: Groq didn't answer a repair. Run this command again later.\n`);
      return;
    }

    const seconds = Math.round((Date.now() - started) / 1000);
    const result: Result = { number, ...wish, ...made, seconds, requests: requests - before, version };
    results.push(result);
    appendFileSync(RESULTS, JSON.stringify(result) + "\n");
    console.log(`${number}. ${wish.difficulty}, ${wish.wish.slice(0, 60)}: ${made.result}, ${made.tries.length} tries, ${seconds} s`);
  }
}

function readResults(): Result[] {
  if (!existsSync(RESULTS)) return [];
  const lines = readFileSync(RESULTS, "utf8").split("\n").filter((line) => line !== "");
  return lines.map((line) => JSON.parse(line) as Result);
}
