import { fork } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism, constants, setPriority } from "node:os";
import { fileURLToPath } from "node:url";
import { playtest } from "../src/bot/playtest";
import { measureLevel } from "../src/difficulty/features";
import { generateLevel } from "../src/generator/generate";

// Makes the training data for the difficulty model: one table row per random level, with
// its features and the average bot's win rate.
//   npm run dataset               5000 levels, 100 games each
//   npm run dataset -- 50 20      50 levels, 20 games each
//
// Several copies of this script share the work. If it is stopped, run the same command
// again: finished levels are already in the file and are skipped.

const FOLDER = "data";
const FIRST_SEED = 100_001; // far from the small seeds used for trying things out

const levels = Number(process.argv[2] ?? 5000);
const games = Number(process.argv[3] ?? 100);

if (process.send) work();
else manage();

/** A helper copy: gets a seed, answers with a finished row, and waits for the next seed. */
function work(): void {
  process.on("message", (seed: number) => {
    const level = generateLevel(seed);
    const row = { seed, ...measureLevel(level), winRate: playtest(level, "average", games).winRate };
    process.send!(row);
  });
}

/** The main copy: hands out the seeds and saves the rows. */
function manage(): void {
  if (![levels, games].every((number) => Number.isInteger(number) && number > 0)) {
    console.error("Use whole numbers: npm run dataset -- <levels> <games per level>");
    process.exitCode = 1;
    return;
  }

  mkdirSync(FOLDER, { recursive: true });
  const file = `${FOLDER}/levels-${games}-games.csv`;
  const finished = new Set(existsSync(file) ? readRows(file).map(seedOf) : []);
  const todo = Array.from({ length: levels }, (_, i) => FIRST_SEED + i).filter((seed) => !finished.has(seed));
  const total = todo.length;
  console.log(`${finished.size} levels are already in ${file}; ${total} to go.`);

  let done = 0;
  const started = Date.now();
  // Leave some processor cores free, so the computer stays usable.
  const helpers = Math.min(total, Math.max(1, Math.floor(availableParallelism() * 0.6)));

  for (let i = 0; i < helpers; i++) {
    const helper = fork(fileURLToPath(import.meta.url), process.argv.slice(2));
    setPriority(helper.pid!, constants.priority.PRIORITY_BELOW_NORMAL);
    const giveWork = (): void => {
      const seed = todo.shift();
      if (seed === undefined) helper.disconnect();
      else helper.send(seed);
    };

    helper.on("message", (row: Record<string, number>) => {
      if (!existsSync(file)) writeFileSync(file, Object.keys(row).join(",") + "\n");
      const values = Object.values(row).map((value) => Math.round(value * 10_000) / 10_000);
      appendFileSync(file, values.join(",") + "\n");
      done++;
      if (done % 100 === 0 || done === total) {
        const minutes = (Date.now() - started) / 60_000;
        console.log(`${done} of ${total} levels, about ${((minutes / done) * (total - done)).toFixed(0)} minutes left`);
      }
      if (done === total) sortRows(file);
      giveWork();
    });
    helper.on("exit", (code) => {
      if (code !== 0) {
        console.error("A helper stopped too early. Run the same command again to finish the rest.");
        process.exitCode = 1;
      }
    });
    giveWork();
  }
}

/** The helpers finish in a random order; sorting makes the file the same every time. */
function sortRows(file: string): void {
  const header = readFileSync(file, "utf8").split("\n")[0];
  const rows = readRows(file).sort((a, b) => seedOf(a) - seedOf(b));
  writeFileSync(file, [header, ...rows].join("\n") + "\n");
}

function readRows(file: string): string[] {
  return readFileSync(file, "utf8").trim().split("\n").slice(1);
}

function seedOf(row: string): number {
  return Number(row.split(",")[0]);
}
