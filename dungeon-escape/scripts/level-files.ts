import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const DEFAULT_FOLDER = "public/levels";

/**
 * The files and folders named after the command. A folder means every level file in it.
 * Without any names, it is public/levels.
 */
export function chooseFiles(): string[] {
  const named = process.argv.slice(2);
  return (named.length > 0 ? named : [DEFAULT_FOLDER]).flatMap((path) =>
    statSync(path, { throwIfNoEntry: false })?.isDirectory() ? filesIn(path) : [path],
  );
}

/** Every level file in a folder, in order of name. */
export function filesIn(folder: string): string[] {
  return readdirSync(folder)
    .filter((file) => file.endsWith(".json"))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .map((file) => join(folder, file));
}

/** Reads a JSON file. Returns undefined if it is missing or not valid JSON. */
export function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
}
