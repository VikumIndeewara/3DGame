import { mkdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { playtest } from "../src/bot/playtest";
import { drawPlan } from "../src/maker/draw";
import { parsePlan } from "../src/maker/plan";
import type { Level, Position } from "../src/rules/level";
import { readJson } from "./level-files";

// Draws a plan of rooms as a map and checks it:
//   npm run plan                          the example plan
//   npm run plan -- my-plan.json 7        another plan, drawn with seed 7
//
// The finished level is saved in generated/.

const FOLDER = "generated";

const file = process.argv[2] ?? "scripts/plans/example.json";
const seed = Number(process.argv[3] ?? 1);

const data = readJson(file);
const result = parsePlan(data);
if (data === undefined) fail([`${file} is missing or is not valid JSON.`]);
else if (!result.ok) fail(result.errors);
else {
  const { level, errors } = drawPlan(result.plan, seed);
  if (level) showMap(level);
  if (level && errors.length === 0) save(level);
  else fail(errors);
}

/** S start, E exit, M monster, small letter key, capital letter door. */
function showMap(level: Level): void {
  const map = level.grid.map((row) => [...row]);
  const mark = ([column, row]: Position, letter: string): void => {
    map[row][column] = letter;
  };
  for (const { patrol } of level.monsters) mark(patrol[0], "M");
  for (const { color, at } of level.keys) mark(at, color[0]);
  for (const { color, at } of level.doors) mark(at, color[0].toUpperCase());
  mark(level.start, "S");
  mark(level.exit, "E");
  console.log(`\n${level.name}\n\n${map.map((row) => row.join("")).join("\n")}\n`);
}

function save(level: Level): void {
  mkdirSync(FOLDER, { recursive: true });
  const target = join(FOLDER, `plan-${basename(file)}`);
  writeFileSync(target, JSON.stringify(level, null, 2) + "\n");
  console.log(`OK. The average bot wins ${Math.round(playtest(level, "average", 100).winRate * 100)}% of its games.`);
  console.log(`Saved as ${target}`);
}

function fail(errors: string[]): void {
  console.log("BROKEN");
  for (const error of errors) console.log(`  - ${error}`);
  process.exitCode = 1;
}
