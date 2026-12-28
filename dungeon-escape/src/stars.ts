import { measureLevel } from "./difficulty/features";
import type { Level } from "./rules/level";

// Stars for finishing a level quickly. The times come from the level itself, so new levels
// get fair ones without anybody writing them down.

/** The longest time, in seconds, that still earns three or two stars. */
export interface StarTimes {
  three: number;
  two: number;
}

/**
 * Three stars: as fast as walking the shortest way without a single stop, so you have to run
 * a little. Two stars: twice that time. Any slower win gets one star.
 */
export function findStarTimes(level: Level): StarTimes {
  const three = Math.ceil(measureLevel(level).walkSeconds);
  return { three, two: three * 2 };
}

export function countStars(time: number, { three, two }: StarTimes): 1 | 2 | 3 {
  if (toTenths(time) <= three) return 3;
  return toTenths(time) <= two ? 2 : 1;
}

export function drawStars(count: number): string {
  return "★".repeat(count) + "☆".repeat(3 - count);
}

/** Leaves out everything after the first decimal, so 20.04 s still counts as 20 s. */
export function toTenths(time: number): number {
  return Math.floor(time * 10 + 1e-6) / 10;
}

/** Turns seconds into minutes and seconds: 1:05, or 1:05.3 with tenths. */
export function formatTime(time: number, withTenths = false): string {
  const tenths = Math.round(toTenths(time) * 10);
  const seconds = Math.floor(tenths / 10);
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return withTenths ? `${clock}.${tenths % 10}` : clock;
}
