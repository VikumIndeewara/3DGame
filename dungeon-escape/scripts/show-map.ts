import type { Level, Position } from "../src/rules/level";

/** Prints a level: S start, E exit, M monster, small letter key, capital letter door. */
export function showMap(level: Level): void {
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
