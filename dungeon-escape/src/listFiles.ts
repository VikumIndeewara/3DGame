import { readdirSync } from "node:fs";

/** The files in public/<folder>, in order of name. */
export function listFiles(folder: string, extensions: RegExp): string[] {
  return readdirSync(`public/${folder}`)
    .filter((file) => extensions.test(file))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
}