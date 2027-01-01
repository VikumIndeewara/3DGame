"use client";

import { useCallback, useEffect, useState } from "react";
import type { Level } from "../rules/level";
import type { ReadyMade } from "../server/readyMade";
import { CharacterViewer } from "./CharacterViewer";
import { CustomScreen } from "./CustomScreen";
import { Game } from "./Game";
import { LevelsScreen } from "./LevelsScreen";
import { MainMenu } from "./MainMenu";
import { hasSharedLevel, makeShareLink, readSharedLevel } from "./shareLink";

type Playing = { level: Level } | { readyMade: number };

/**
 * What is on the page: a screen, a new level, a ready-made level (counted from 0), or the
 * character viewer, which remembers the game to go back to.
 */
type Screen = "menu" | "levels" | "custom" | Playing | { viewerFrom: Playing };

interface Props {
  /** The level that the bot plays behind the menu. */
  menuLevel: Level;
  readyMade: ReadyMade[];
}

export function Home({ menuLevel, readyMade }: Props) {
  const [screen, setScreen] = useState<Screen>("menu");
  // The level from a shared link, or the last new level that was played.
  const [lastLevel, setLastLevel] = useState<Level | null>(null);
  const [isDeveloper, setIsDeveloper] = useState(false);
  const [isLinkBroken, setIsLinkBroken] = useState(false);
  // useCallback keeps these the same functions. New ones would make the game start again.
  const showLevels = useCallback(() => setScreen("levels"), []);
  const showCustom = useCallback(() => setScreen("custom"), []);
  const showMenu = useCallback(() => setScreen("menu"), []);
  const showCharacters = useCallback((readyMade: number) => {
    setScreen((now) => ({ viewerFrom: typeof now === "object" && "level" in now ? now : { readyMade } }));
  }, []);

  // Adding ?level=2 to the address skips the menu, which is handy for testing.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("level");
    if (wanted !== null) setScreen({ readyMade: Number(wanted) - 1 });
  }, []);

  // ?dev starts level 1 with the tools for testing, and ?dev=3 starts level 3.
  // ?dev=characters opens the character viewer. This works only with "npm run dev", so nobody can cheat on the real website.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("dev");
    if (wanted === null || process.env.NODE_ENV !== "development") return;
    setIsDeveloper(true);
    if (wanted === "characters") setScreen({ viewerFrom: { readyMade: 0 } });
    else setScreen({ readyMade: Number(wanted || 1) - 1 });
  }, []);

  // A shared link holds a level.
  useEffect(() => {
    async function openLink(): Promise<void> {
      const { hash } = window.location;
      if (!hasSharedLevel(hash)) return;
      const level = await readSharedLevel(hash);
      setLastLevel(level);
      setIsLinkBroken(level === null);
      setScreen("custom");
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

  if (screen === "menu") {
    return <MainMenu level={menuLevel} onPlay={showLevels} onCustomLevel={showCustom} />;
  }
  if (screen === "levels") {
    return <LevelsScreen levels={readyMade} onPick={(index) => setScreen({ readyMade: index })} onBack={showMenu} />;
  }
  if (screen === "custom") {
    return <CustomScreen lastLevel={lastLevel} isLinkBroken={isLinkBroken} onPlay={play} onBack={showMenu} />;
  }
  if ("viewerFrom" in screen) {
    return <CharacterViewer onBack={() => setScreen(screen.viewerFrom)} />;
  }
  const exits = { isDeveloper, onMenu: showMenu, onCharacters: showCharacters };
  return "level" in screen ? (
    <Game newLevel={screen.level} startAt={0} onLeave={showCustom} {...exits} />
  ) : (
    <Game newLevel={null} startAt={screen.readyMade} onLeave={showLevels} {...exits} />
  );
}
