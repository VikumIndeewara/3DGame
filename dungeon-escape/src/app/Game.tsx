"use client";

import { useEffect } from "react";
import { startGame } from "../main";
import type { Level } from "../rules/level";

interface Props {
  /** The level to play, or null for the ready-made ones. */
  newLevel: Level | null;
  /** Which ready-made level comes first, counted from 0. */
  startAt: number;
  onLeave: () => void;
  onMenu: () => void;
}

export function Game({ newLevel, startAt, onLeave, onMenu }: Props) {
  // startGame returns its own stop function, which React calls when the game leaves the page.
  useEffect(() => startGame(newLevel, startAt, { onLeave, onMenu }), [newLevel, startAt, onLeave, onMenu]);
  return null;
}
