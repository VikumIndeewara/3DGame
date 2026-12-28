import { DIFFICULTIES, pointsOff } from "../src/maker/difficulty";
import { measureWater, waterPointsOff } from "../src/maker/water";
import type { Level } from "../src/rules/level";
import type { Result, Wish } from "./evaluate";

// Prints the results of the 100-wish test.

// Dollars per million tokens on Groq's paid plan, looked up in December 2026.
const PRICE_IN = 0.33;
const PRICE_OUT = 0.71;

/** A level to judge: the first try or the final level. Null if there is none that works. */
type Pick = (result: Result) => Level | null;
const firstTry: Pick = ({ tries }) => tries[0].level;
const afterRepair: Pick = ({ usedTry, tries }) => (usedTry === null ? null : tries[usedTry].level);

export function showReport(results: Result[], wishCount: number): void {
  console.log(`${results.length} of ${wishCount} wishes are done.`);
  if (results.length === 0) return;

  const compare = (group: Result[], test: (result: Result, level: Level) => boolean) => {
    const share = (pick: Pick): string => {
      const good = group.filter((result) => {
        const level = pick(result);
        return level !== null && test(result, level);
      });
      return `${good.length} of ${group.length} (${Math.round((100 * good.length) / group.length)}%)`;
    };
    return { "first try": share(firstTry), "after repair": share(afterRepair) };
  };

  const askedFor = results.filter(({ expect }) => Object.keys(expect).length > 0);
  const table: Record<string, object> = {
    "can be won": compare(results, () => true),
    "right difficulty": compare(results, hasRightDifficulty),
  };
  if (askedFor.length > 0) table["has the doors, monsters and water asked for"] = compare(askedFor, hasWhatWasAsked);
  table["all of this"] = compare(results, (result, level) => hasRightDifficulty(result, level) && hasWhatWasAsked(result, level));
  console.table(table);

  console.log("\nRight difficulty, for each difficulty:");
  const groups = DIFFICULTIES.map((name) => [name, results.filter(({ difficulty }) => difficulty === name)] as const);
  console.table(Object.fromEntries(groups.filter(([, group]) => group.length > 0).map(([name, group]) => [name, compare(group, hasRightDifficulty)])));

  const answers = results.map(({ tries }) => tries.map(({ answer }) => answer));
  const tokensIn = sum(answers.flat().map((answer) => answer.tokensIn));
  const tokensOut = sum(answers.flat().map((answer) => answer.tokensOut));
  const dollars = (tokensIn * PRICE_IN + tokensOut * PRICE_OUT) / 1_000_000;
  const thinking = answers.map((list) => sum(list.map(({ seconds }) => seconds)));

  console.log(`\nSaved level used instead: ${results.filter(({ result }) => result === "saved").length}`);
  console.log(`Tries per level: ${(answers.flat().length / results.length).toFixed(1)} on average`);
  console.log(`Seconds per level, in the middle: ${middle(thinking).toFixed(1)} for the LLM, ${middle(results.map(({ seconds }) => seconds))} in total with the bot and the free limit`);
  console.log(`Tokens per level: ${Math.round((tokensIn + tokensOut) / results.length)} on average`);
  console.log(`Price of 100 levels on the paid plan: $${((100 * dollars) / results.length).toFixed(2)}`);
}

function hasRightDifficulty({ tries, difficulty }: Result, level: Level): boolean {
  const attempt = tries.find((attempt) => attempt.level === level);
  return attempt?.winPercent != null && pointsOff(attempt.winPercent, difficulty) === 0;
}

/** Compares with our own notes in wishes.json, not with what the LLM says the wish means. */
function hasWhatWasAsked({ expect }: Wish, level: Level): boolean {
  return (
    (expect.doors === undefined || level.doors.length === expect.doors) &&
    (expect.monsters === undefined || level.monsters.length === expect.monsters) &&
    (expect.water === undefined || waterPointsOff(measureWater(level), expect.water) === 0)
  );
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function middle(values: number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
}
