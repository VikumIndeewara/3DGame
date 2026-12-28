"use client";

import { useEffect } from "react";
import { startGame } from "../main";
import type { Level } from "../rules/level";

interface Props {
  /** The level to play, or null for the ready-made ones. */
  newLevel: Level | null;
  onLeave: () => void;
}

export function Game({ newLevel, onLeave }: Props) {
  // startGame returns its own stop function, which React calls when the game leaves the page.
  useEffect(() => startGame(newLevel, onLeave), [newLevel, onLeave]);
  return null;
}
