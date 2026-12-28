"use client";

import { useEffect } from "react";
import { startGame } from "../main";

export function Game() {
  // startGame returns its own stop function, which React calls when the game leaves the page.
  useEffect(() => startGame(), []);
  return null;
}