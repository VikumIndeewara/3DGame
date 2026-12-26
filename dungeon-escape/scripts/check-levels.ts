import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { checkLevel } from "../src/rules/checker";
import { parseLevel } from "../src/rules/level";

// Checks level files from the terminal:
//   npm run check                   every file in public/levels
//   npm run check -- some/file.json only the files you name

const FOLDER = "public/levels";

function findProblems(file: string): string[] {
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return ["The file is missing or is not valid JSON."];
  }
  const result = parseLevel(data);
  return result.ok ? checkLevel(result.level) : result.errors;
}

const named = process.argv.slice(2);
const files =
  named.length > 0
    ? named
    : readdirSync(FOLDER)
        .filter((file) => file.endsWith(".json"))
        .map((file) => join(FOLDER, file));

let broken = 0;
for (const file of files) {
  const problems = findProblems(file);
  if (problems.length > 0) broken++;
  console.log(`${problems.length === 0 ? "OK     " : "BROKEN "} ${basename(file)}`);
  for (const problem of problems) console.log(`         - ${problem}`);
}
console.log(`\n${files.length - broken} of ${files.length} levels can be won.`);

// A non-zero exit code tells other programs that something failed.
process.exitCode = broken > 0 ? 1 : 0;
