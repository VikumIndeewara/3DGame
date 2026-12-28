"use client";

import { useCallback, useEffect, useState } from "react";
import type { Level } from "../rules/level";
import { Game } from "./Game";
import { hasSharedLevel, makeShareLink, readSharedLevel } from "./shareLink";
import { StartScreen } from "./StartScreen";

/** What is on the page: the start screen, a new level, or the ready-made levels. */
type Screen = "start" | "ready-made" | { level: Level };

export function Home() {
  const [screen, setScreen] = useState<Screen>("start");
  // The level from a shared link, or the last new level that was played.
  const [lastLevel, setLastLevel] = useState<Level | null>(null);
  const [isLinkBroken, setIsLinkBroken] = useState(false);
  // useCallback keeps this the same function. A new one would make the game start again.
  const showStart = useCallback(() => setScreen("start"), []);

  // Adding ?level=2 to the address skips the start screen, which is handy for testing.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("level")) setScreen("ready-made");
  }, []);

  // A shared link holds a level.
  useEffect(() => {
    async function openLink(): Promise<void> {
      const { hash } = window.location;
      if (!hasSharedLevel(hash)) return;
      const level = await readSharedLevel(hash);
      setLastLevel(level);
      setIsLinkBroken(level === null);
    }
    void openLink();

    // Pasting another link into the same tab changes only the part after the #, and then the
    // browser doesn't load the page again by itself.
    const reload = (): void => window.location.reload();
    window.addEventListener("hashchange", reload);
    return () => window.removeEventListener("hashchange", reload);
  }, []);

  function play(level: Level): void {
    setLastLevel(level);
    setIsLinkBroken(false);
    setScreen({ level });
    // With the level in the address, it is still there after the page is reloaded.
    void makeShareLink(level).then((link) => window.history.replaceState(null, "", link));
  }

  if (screen === "start") {
    return (
      <StartScreen
        lastLevel={lastLevel}
        isLinkBroken={isLinkBroken}
        onPlay={play}
        onPlayReadyMade={() => setScreen("ready-made")}
      />
    );
  }
  return <Game newLevel={screen === "ready-made" ? null : screen.level} onLeave={showStart} />;
}
