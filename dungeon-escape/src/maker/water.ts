import type { Level } from "../rules/level";
import { pointsOutside, type Range } from "./difficulty";
import type { Plan } from "./plan";

// Checks that a level has about as much water as the wish asks for. The LLM decides what the
// wish means (plan.waterWish), and this file measures whether the map really has it.

type WaterWish = Plan["waterWish"];

/** The part of all open tiles that is water, in percent. */
const AMOUNTS: Record<WaterWish, Range> = {
  any: { from: 0, to: 100 },
  none: { from: 0, to: 0 },
  little: { from: 3, to: 30 },
  half: { from: 35, to: 65 },
  most: { from: 60, to: 100 },
};

export function measureWater(level: Level): number {
  const open = level.grid.join("").replaceAll("#", "");
  return Math.round((100 * open.replaceAll(".", "").length) / open.length);
}

/** How many points the amount of water is off. 0 means it fits the wish. */
export function waterPointsOff(waterPercent: number, wish: WaterWish): number {
  return pointsOutside(waterPercent, AMOUNTS[wish]);
}

/** Tells the LLM what to change. Returns null if the amount fits the wish. */
export function explainWater(waterPercent: number, wish: WaterWish): string | null {
  if (waterPointsOff(waterPercent, wish) === 0) return null;
  const { from, to } = AMOUNTS[wish];
  const wanted = from === to ? `${from}%` : `${from}% to ${to}%`;
  const measured = `${waterPercent}% of the level is water, but "waterWish": "${wish}" means ${wanted}.`;
  return waterPercent < from
    ? `${measured} Set "water" to "all" in more rooms, starting with the largest ones.`
    : `${measured} Set "water" to "some" or "none" in more rooms, starting with the largest ones.`;
}
