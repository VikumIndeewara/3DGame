import { parseLevel, type Level } from "./rules/level";

/** Loads every level file, in order of file name. Broken levels are reported and skipped. */
export async function loadLevels(): Promise<Level[]> {
  const files = (await fetchJson("index.json")) as string[] | null;
  if (!files) return [];
  const levels = await Promise.all(files.map(loadLevel));
  return levels.filter((level) => level !== null);
}

async function loadLevel(file: string): Promise<Level | null> {
  const data = await fetchJson(file);
  if (data === null) return null;

  const result = parseLevel(data);
  if (!result.ok) {
    console.error(`${file} has problems:\n- ${result.errors.join("\n- ")}`);
    return null;
  }
  return result.level;
}

async function fetchJson(file: string): Promise<unknown> {
  try {
    const response = await fetch(`/levels/${file}`);
    return await response.json();
  } catch {
    console.error(`Could not read ${file}. The file is missing or is not valid JSON.`);
    return null;
  }
}
