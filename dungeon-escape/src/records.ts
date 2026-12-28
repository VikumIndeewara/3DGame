import type { Level } from "./rules/level";
import { toTenths } from "./stars";

// The player's best time for every level. Like the settings, it is kept in this browser only.

const STORAGE_NAME = "dungeon-escape-records";

/** The best time in seconds, or null if the player hasn't finished this level yet. */
export function loadRecord(level: Level): number | null {
  const time = readAll()[nameOf(level)];
  return typeof time === "number" && time > 0 ? time : null;
}

/** Saves the time if it is the best one so far. */
export function saveTime(level: Level, time: number): void {
  const record = loadRecord(level);
  if (record !== null && toTenths(time) >= record) return;
  try {
    window.localStorage.setItem(STORAGE_NAME, JSON.stringify({ ...readAll(), [nameOf(level)]: toTenths(time) }));
  } catch {
    // Storage is turned off or full. The record then can't be kept.
  }
}

/** The map itself, without its title. If a level changes, its old record no longer counts. */
function nameOf({ name: _title, ...map }: Level): string {
  return JSON.stringify(map);
}

function readAll(): Record<string, unknown> {
  try {
    const data: unknown = JSON.parse(window.localStorage.getItem(STORAGE_NAME) ?? "{}");
    return typeof data === "object" && data !== null ? (data as Record<string, unknown>) : {};
  } catch {
    return {}; // storage is turned off, or somebody changed it by hand
  }
}
