import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateLevel } from "../src/generator/generate";
import type { Level } from "../src/rules/level";

// Makes random levels, from the terminal:
//   npm run generate            10 levels, with the seeds 1 to 10
//   npm run generate -- 50      50 levels, with the seeds 1 to 50
//   npm run generate -- 50 200  50 levels, with the seeds 200 to 249

const FOLDER = "generated";

/** Like normal JSON, but with positions such as [3, 4] on one line. */
function toJson(level: Level): string {
  return JSON.stringify(level, null, 2).replace(/\[\s+(\d+),\s+(\d+)\s+\]/g, "[$1, $2]") + "\n";
}

const count = Number(process.argv[2] ?? 10);
const firstSeed = Number(process.argv[3] ?? 1);

if (!Number.isInteger(count) || count < 1 || !Number.isInteger(firstSeed)) {
  console.error("Use whole numbers: npm run generate -- <how many> <first seed>");
  process.exitCode = 1;
} else {
  mkdirSync(FOLDER, { recursive: true });
  for (let seed = firstSeed; seed < firstSeed + count; seed++) {
    writeFileSync(join(FOLDER, `random-${seed}.json`), toJson(generateLevel(seed)));
  }
  console.log(`Made ${count} levels in the "${FOLDER}" folder.`);
}
