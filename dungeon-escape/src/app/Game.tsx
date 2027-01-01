"use client";

import { useEffect } from "react";
import { startGame } from "../main";
import type { Level } from "../rules/level";

interface Props {
  /** The level to play, or null for the ready-made ones. */
  newLevel: Level | null;
  /** Which ready-made level comes first, counted from 0. */
  startAt: number;
  isDeveloper: boolean;
  onLeave: () => void;
  onMenu: () => void;
  onCharacters: (levelIndex: number) => void;
}

export function Game({ newLevel, startAt, isDeveloper, onLeave, onMenu, onCharacters }: Props) {
  // startGame returns its own stop function, which React calls when the game leaves the page.
  // startGame is in the list too: when you save a code file, it is a new function, and only
  // then does React start the game again with the new code.
  useEffect(
    () => startGame(newLevel, startAt, { onLeave, onMenu, onCharacters }, isDeveloper),
    [startGame, newLevel, startAt, isDeveloper, onLeave, onMenu, onCharacters],
  );
  return null;
}
