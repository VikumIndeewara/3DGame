import type { Level } from "../rules/level";
import { slashes } from "../rules/monster";
import { createRandom } from "../rules/random";
import { createGame } from "../rules/state";
import { step, TICK } from "../rules/step";
import { createBot, SKILLS, type SkillName } from "./bot";

const TIME_LIMIT = 180; // seconds of game time before the bot gives up
const NEAR_MISS_DISTANCE = 1.5; // a slash that misses the player by less than this counts

export interface GameResult {
  outcome: "won" | "lost" | "gave up";
  time: number;
  health: number;
  nearMisses: number;
}

export interface Report {
  runs: number;
  /** From 0 to 1. */
  winRate: number;
  gaveUp: number;
  /** Averages over the games that were won; null if there were none. */
  winTime: number | null;
  winHealth: number | null;
  /** Average per game, over all games. */
  nearMisses: number;
}

/** Plays one whole game. The same level, skill and seed always give the same result. */
export function playGame(level: Level, skill: SkillName, seed: number): GameResult {
  const bot = createBot(SKILLS[skill], createRandom(seed));
  let state = createGame(level);
  let nearMisses = 0;

  while (state.status === "playing" && state.time < TIME_LIMIT) {
    const before = state;
    state = step(state, bot(state), TICK);

    const { player, monsters } = state;
    if (player.health < before.player.health) continue;
    nearMisses += monsters.filter(
      (monster, i) =>
        slashes(before.monsters[i], monster) &&
        Math.hypot(monster.x - player.x, monster.z - player.z) < NEAR_MISS_DISTANCE,
    ).length;
  }

  const outcome = state.status === "playing" ? "gave up" : state.status;
  return { outcome, time: state.time, health: state.player.health, nearMisses };
}

/** Plays many games with the seeds 1, 2, 3 and so on, and sums them up. */
export function playtest(level: Level, skill: SkillName, runs: number): Report {
  const results = Array.from({ length: runs }, (_, i) => playGame(level, skill, i + 1));
  const wins = results.filter((result) => result.outcome === "won");
  return {
    runs,
    winRate: wins.length / runs,
    gaveUp: results.filter((result) => result.outcome === "gave up").length,
    winTime: average(wins.map((win) => win.time)),
    winHealth: average(wins.map((win) => win.health)),
    nearMisses: average(results.map((result) => result.nearMisses)) ?? 0,
  };
}

function average(numbers: number[]): number | null {
  if (numbers.length === 0) return null;
  return numbers.reduce((sum, number) => sum + number, 0) / numbers.length;
}
