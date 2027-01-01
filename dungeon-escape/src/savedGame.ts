import type { Look } from "./input/mouse";
import type { Level } from "./rules/level";
import { createGame, type GameState } from "./rules/state";

// Developer mode only. When you save a code file, the dev server puts the new code into the open
// page and the game starts again with it. This keeps the running game, so it goes on where it was.

export interface Tools {
  isGod: boolean;
  isPaused: boolean;
  isSlow: boolean;
  /** Where the free camera is, or null if it isn't used. */
  camera: [number, number, number] | null;
}

interface SavedGame {
  state: GameState;
  look: Look;
  tools: Tools;
}

// Variables in a code file are lost when the file is loaded again. The page itself stays.
const page = globalThis as { savedGame?: SavedGame };

export function keepGame(game: SavedGame): void {
  page.savedGame = game;
}

/** Gives the kept game back, once. Returns null if it doesn't fit to the levels any more. */
export function takeGame(levels: Level[]): (SavedGame & { levelIndex: number }) | null {
  const game = page.savedGame;
  delete page.savedGame;
  if (!game) return null;
  const id = JSON.stringify(game.state.level);
  const levelIndex = levels.findIndex((level) => JSON.stringify(level) === id);
  if (levelIndex === -1) return null;

  // If the game is over, or the new code has other fields in the state, begin this level again.
  const fresh = createGame(game.state.level);
  const isUsable = game.state.status === "playing" && describe(game.state) === describe(fresh);
  return { ...game, levelIndex, state: isUsable ? game.state : fresh };
}

/** The names of all fields. */
function describe(state: GameState): string {
  return [state, state.player, state.monsters[0] ?? {}].map((part) => Object.keys(part).sort().join()).join("|");
}
