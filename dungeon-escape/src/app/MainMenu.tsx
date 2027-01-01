"use client";

import { useEffect, useRef, useState } from "react";
import { showLivingMap } from "../livingMap";
import type { Level } from "../rules/level";
import { SettingsWindow } from "./SettingsWindow";

interface Props {
  /** The level that the bot plays behind the menu. */
  level: Level;
  onPlay: () => void;
  onCustomLevel: () => void;
}

export function MainMenu({ level, onPlay, onCustomLevel }: Props) {
  const map = useRef<HTMLDivElement>(null);
  const [isMapShown, setIsMapShown] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  useEffect(() => {
    if (!map.current) return;
    const remove = showLivingMap(map.current, level);
    setIsMapShown(remove !== null);
    return () => remove?.();
  }, [showLivingMap, level]); // showLivingMap is a new function when the code has changed

  return (
    <main className="menu">
      <div className="menu-map" ref={map} aria-hidden="true" />
      <h1>Dungeon Escape</h1>
      <nav>
        <button className="menu-play" onClick={onPlay}>Play</button>
        <button onClick={onCustomLevel}>Custom level</button>
        <button onClick={() => setIsSettingsOpen(true)}>Settings</button>
      </nav>
      {isMapShown && <p className="menu-note">The bot is playing this level. Press Play to try it yourself.</p>}
      {isSettingsOpen && <SettingsWindow onClose={() => setIsSettingsOpen(false)} />}
    </main>
  );
}
