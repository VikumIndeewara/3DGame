// What "easy", "medium" and "hard" mean: how often the average bot should win.

export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/** In percent, both ends included. */
export const BANDS: Record<Difficulty, { from: number; to: number }> = {
  easy: { from: 80, to: 95 },
  medium: { from: 50, to: 79 },
  hard: { from: 20, to: 49 },
};

/** How many points a win rate is outside the band. 0 means the difficulty is right. */
export function pointsOff(winPercent: number, difficulty: Difficulty): number {
  const { from, to } = BANDS[difficulty];
  return Math.max(from - winPercent, winPercent - to, 0);
}

/** Tells the LLM what to change. Returns null if the difficulty is right. */
export function explainDifficulty(winPercent: number, difficulty: Difficulty): string | null {
  if (pointsOff(winPercent, difficulty) === 0) return null;
  const { from, to } = BANDS[difficulty];
  const measured =
    `A typical player wins ${winPercent}% of the games in this level, but a level that is ${difficulty} ` +
    `needs ${from}% to ${to}%.`;
  return winPercent < from
    ? `${measured} Make it easier: use fewer monsters, let them patrol further from the way the player must ` +
        "take, or add a second way around them."
    : `${measured} Make it harder: let monsters patrol the rooms the player must cross, use one more monster ` +
        "if the wish allows it, or make the way to the key and the exit longer.";
}
