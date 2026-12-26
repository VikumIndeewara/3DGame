import { basename } from "node:path";
import { SKILLS, type SkillName } from "../src/bot/bot";
import { playtest } from "../src/bot/playtest";
import { checkLevel } from "../src/rules/checker";
import { parseLevel } from "../src/rules/level";
import { chooseFiles, readJson } from "./level-files";

// Lets the bot play levels, from the terminal:
//   npm run bot                   every file in public/levels
//   npm run bot -- generated      every file in another folder (or name a file)

const RUNS = 100;

for (const file of chooseFiles()) {
  const result = parseLevel(readJson(file));
  if (!result.ok || checkLevel(result.level).length > 0) {
    console.log(`\n${basename(file)} is broken. Run "npm run check" to see why.`);
    process.exitCode = 1;
    continue;
  }

  console.log(`\n${result.level.name} (${RUNS} games per skill)`);
  console.log("  skill      wins  time to win  health left  near misses  gave up");
  for (const skill of Object.keys(SKILLS) as SkillName[]) {
    const report = playtest(result.level, skill, RUNS);
    const columns = [
      skill.padEnd(9),
      `${Math.round(report.winRate * 100)}%`.padStart(5),
      (report.winTime === null ? "-" : `${report.winTime.toFixed(0)} s`).padStart(11),
      (report.winHealth?.toFixed(1) ?? "-").padStart(11),
      report.nearMisses.toFixed(1).padStart(11),
      String(report.gaveUp).padStart(7),
    ];
    console.log(`  ${columns.join("  ")}`);
  }
}
