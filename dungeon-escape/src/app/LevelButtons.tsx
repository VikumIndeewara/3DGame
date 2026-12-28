"use client";

import { useState } from "react";
import type { Level } from "../rules/level";
import { makeShareLink } from "./shareLink";

/** Play a level, or copy a link that opens it on any computer. */
export function LevelButtons({ level, onPlay }: { level: Level; onPlay: (level: Level) => void }) {
  const [isCopied, setIsCopied] = useState(false);
  const [link, setLink] = useState<string | null>(null); // shown only if copying fails

  async function copyLink(): Promise<void> {
    const address = await makeShareLink(level);
    try {
      await navigator.clipboard.writeText(address);
      setIsCopied(true);
    } catch {
      setLink(address); // the browser doesn't allow copying, so let the visitor do it
    }
  }

  return (
    <>
      <div className="start-buttons">
        <button onClick={() => onPlay(level)}>Play it</button>
        <button className="start-second" onClick={copyLink}>
          {isCopied ? "Link copied" : "Copy link"}
        </button>
      </div>
      {link && <input className="start-link" readOnly aria-label="Link to this dungeon" value={link} onFocus={(event) => event.target.select()} />}
    </>
  );
}
