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
//   npm run dataset -- refresh    measure the features again, but keep the win rates
//
// Several copies of this script share the work. If it is stopped, run the same command
// again: finished levels are already in the file and are skipped.
//
// "refresh" is for when features.ts has changed. If the game rules, the bot or the level
// generator have changed, the win rates are out of date too: delete the file and start again.

const FOLDER = "data";
const FIRST_SEED = 100_001; // far from the small seeds used for trying things out

/** One level to work on. With a known win rate, the bot doesn't need to play it. */
interface Task {
  seed: number;
  games: number;
  winRate?: number;
}
type Row = Record<string, number>;

if (process.send) work();
else if (process.argv[2] === "refresh") refresh(100);
else make(Number(process.argv[2] ?? 5000), Number(process.argv[3] ?? 100));

/** A helper copy: gets a task, answers with a finished row, and waits for the next task. */
function work(): void {
  process.on("message", ({ seed, games, winRate }: Task) => {
    const level = generateLevel(seed);
    const row: Row = {
      seed,
      ...measureLevel(level),
      winRate: winRate ?? playtest(level, "average", games).winRate,
    };
    process.send!(row);
  });
}

function make(levels: number, games: number): void {
  if (![levels, games].every((number) => Number.isInteger(number) && number > 0)) {
    fail("Use whole numbers: npm run dataset -- <levels> <games per level>");
    return;
  }

  const file = fileFor(games);
  const header = ["seed", ...Object.keys(measureLevel(generateLevel(FIRST_SEED))), "winRate"].join(",");
  if (!existsSync(file)) {
    mkdirSync(FOLDER, { recursive: true });
    writeFileSync(file, header + "\n");
  } else if (readFileSync(file, "utf8").split("\n")[0] !== header) {
    fail(`The features have changed since ${file} was made. Run: npm run dataset -- refresh`);
    return;
  }

  const finished = new Set(readRows(file).map((row) => row.seed));
  const tasks = Array.from({ length: levels }, (_, i) => ({ seed: FIRST_SEED + i, games }));
  const todo = tasks.filter(({ seed }) => !finished.has(seed));
  console.log(`${finished.size} levels are already in ${file}; ${todo.length} to go.`);

  // Save every row at once, so nothing is lost if the script is stopped.
  shareWork(
    todo,
    (row) => appendFileSync(file, toLine(row)),
    () => writeRows(file, readRows(file)),
  );
}

function refresh(games: number): void {
  const file = fileFor(games);
  if (!existsSync(file)) {
    fail(`${file} does not exist yet. Run: npm run dataset`);
    return;
  }
  const tasks = readRows(file).map(({ seed, winRate }) => ({ seed, games, winRate }));
  const rows: Row[] = [];
  // The old file is only replaced once every row is ready.
  shareWork(tasks, (row) => rows.push(row), () => writeRows(file, rows));
}

/** Hands out the tasks to helper copies, one at a time. */
function shareWork(tasks: Task[], onRow: (row: Row) => void, onFinished: () => void): void {
  const total = tasks.length;
  const todo = [...tasks];
  let done = 0;
  const started = Date.now();
  // Leave some processor cores free, so the computer stays usable.
  const helpers = Math.min(total, Math.max(1, Math.floor(availableParallelism() * 0.6)));

  for (let i = 0; i < helpers; i++) {
    const helper = fork(fileURLToPath(import.meta.url));
    setPriority(helper.pid!, constants.priority.PRIORITY_BELOW_NORMAL);
    const giveWork = (): void => {
      const task = todo.shift();
      if (task) helper.send(task);
      else helper.disconnect();
    };

    helper.on("message", (row: Row) => {
      onRow(row);
      done++;
      if (done % 500 === 0 || done === total) {
        const minutes = (Date.now() - started) / 60_000;
        console.log(`${done} of ${total} levels, about ${((minutes / done) * (total - done)).toFixed(0)} minutes left`);
      }
      if (done === total) onFinished();
      giveWork();
    });
    helper.on("exit", (code) => {
      if (code !== 0) fail("A helper stopped too early. Run the same command again to finish the rest.");
    });
    giveWork();
  }
}

function fileFor(games: number): string {
  return `${FOLDER}/levels-${games}-games.csv`;
}

/** The helpers finish in a random order; sorting makes the file the same every time. */
function writeRows(file: string, rows: Row[]): void {
  const sorted = [...rows].sort((a, b) => a.seed - b.seed);
  writeFileSync(file, Object.keys(sorted[0]).join(",") + "\n" + sorted.map(toLine).join(""));
}

function toLine(row: Row): string {
  return Object.values(row).map((value) => Math.round(value * 10_000) / 10_000).join(",") + "\n";
}

function readRows(file: string): Row[] {
  const [header, ...lines] = readFileSync(file, "utf8").trim().split("\n");
  const names = header.split(",");
  return lines.map((line) => Object.fromEntries(line.split(",").map((value, i) => [names[i], Number(value)])));
}

function fail(message: string): void {
  console.error(message);
  process.exitCode = 1;
}
