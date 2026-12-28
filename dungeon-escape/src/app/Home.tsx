"use client";

import { useCallback, useEffect, useState } from "react";
import type { Level } from "../rules/level";
import { Game } from "./Game";
import { StartScreen } from "./StartScreen";

/** What is on the page: the start screen, a new level, or the ready-made levels. */
type Screen = "start" | "ready-made" | { level: Level };

export function Home() {
  const [screen, setScreen] = useState<Screen>("start");
  // useCallback keeps this the same function. A new one would make the game start again.
  const showStart = useCallback(() => setScreen("start"), []);

  // Adding ?level=2 to the address skips the start screen, which is handy for testing.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("level")) setScreen("ready-made");
  }, []);

  if (screen === "start") {
    return <StartScreen onPlay={(level) => setScreen({ level })} onPlayReadyMade={() => setScreen("ready-made")} />;
  }
  return <Game newLevel={screen === "ready-made" ? null : screen.level} onLeave={showStart} />;
}
