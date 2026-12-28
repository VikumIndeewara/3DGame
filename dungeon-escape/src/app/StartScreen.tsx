"use client";

import { useEffect, useState, type SubmitEvent } from "react";
import { DIFFICULTIES, type Difficulty } from "../maker/difficulty";
import { findWishProblem, LONGEST_WISH } from "../maker/wish";
import type { Level } from "../rules/level";
import { LevelButtons } from "./LevelButtons";
import { LevelReport } from "./LevelReport";
import { requestLevel, type NewLevel } from "./requestLevel";

interface Props {
  /** From a shared link, or the last new level that was played. */
  lastLevel: Level | null;
  isLinkBroken: boolean;
  onPlay: (level: Level) => void;
  onPlayReadyMade: () => void;
}

/** The first thing a visitor sees: describe a dungeon, wait for it, and play it. */
export function StartScreen({ lastLevel, isLinkBroken, onPlay, onPlayReadyMade }: Props) {
  const [wish, setWish] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [isWaiting, setIsWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<NewLevel | null>(null);

  async function makeLevel(event: SubmitEvent): Promise<void> {
    event.preventDefault(); // without this, the browser would reload the page
    const problem = findWishProblem(wish);
    setError(problem);
    if (problem) return;

    setMade(null);
    setIsWaiting(true);
    try {
      setMade(await requestLevel(wish, difficulty));
    } catch (failure) {
      setError((failure as Error).message);
    }
    setIsWaiting(false);
  }

  return (
    <main className="start">
      <h1>Dungeon Escape</h1>
      <p>Describe a dungeon. An AI designs it, and a bot plays it to check that you can escape.</p>

      {isLinkBroken && <p className="start-error">This link is broken or not complete. Ask for a new one, or make your own dungeon.</p>}
      {lastLevel && !made && (
        <section>
          <h2>{lastLevel.name}</h2>
          <p>This dungeon is ready to play.</p>
          <LevelButtons level={lastLevel} onPlay={onPlay} />
        </section>
      )}

      <form onSubmit={makeLevel}>
        <label htmlFor="wish">Your dungeon</label>
        <textarea
          id="wish"
          rows={3}
          maxLength={LONGEST_WISH}
          placeholder="A flooded cave with one locked door and two monsters"
          value={wish}
          disabled={isWaiting}
          onChange={(event) => setWish(event.target.value)}
        />
        <fieldset disabled={isWaiting}>
          <legend>Difficulty</legend>
          {DIFFICULTIES.map((option) => (
            <label key={option}>
              <input
                type="radio"
                name="difficulty"
                checked={option === difficulty}
                onChange={() => setDifficulty(option)}
              />
              {option}
            </label>
          ))}
        </fieldset>
        <button disabled={isWaiting}>Make my dungeon</button>
      </form>

      {/* Screen readers read this part aloud when it changes. */}
      <div aria-live="polite">
        {isWaiting && <p>Designing and testing your dungeon. This can take about a minute.</p>}
        {error && <p className="start-error">{error}</p>}
        {made && (
          <section>
            <h2>{made.level.name}</h2>
            <p>{describe(made)}</p>
          </section>
        )}
      </div>
      {isWaiting && <Seconds />}
      {made && <LevelButtons level={made.level} onPlay={onPlay} />}
      {made && <LevelReport made={made} />}

      <button className="start-second start-ready-made" disabled={isWaiting} onClick={onPlayReadyMade}>
        Play the ready-made levels
      </button>
    </main>
  );
}

/** Counts the seconds, so the visitor can see that something is still happening. */
function Seconds() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds((count) => count + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  return <p>{seconds} s</p>;
}

/** Says honestly how the level turned out. */
function describe({ result, tries, winPercent }: NewLevel): string {
  const bot = `The test bot wins ${winPercent}% of its games.`;
  if (result === "saved") return `The AI didn't manage a working dungeon this time, so this is a ready-made one. ${bot}`;
  const made = `Made in ${tries.length} ${tries.length === 1 ? "try" : "tries"}. ${bot}`;
  return result === "right" ? made : `${made} The difficulty or the amount of water isn't quite what you asked for.`;
}
