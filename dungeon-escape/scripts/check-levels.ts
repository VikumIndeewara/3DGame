import { basename } from "node:path";
import { checkLevel } from "../src/rules/checker";
import { parseLevel } from "../src/rules/level";
import { chooseFiles, readJson } from "./level-files";

// Checks level files from the terminal:
//   npm run check                   every file in public/levels
//   npm run check -- generated      every file in another folder (or name a file)

function findProblems(file: string): string[] {
  const data = readJson(file);
  if (data === undefined) return ["The file is missing or is not valid JSON."];
  const result = parseLevel(data);
  return result.ok ? checkLevel(result.level) : result.errors;
}

const files = chooseFiles();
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
