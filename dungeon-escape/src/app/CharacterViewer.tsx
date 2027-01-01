"use client";

import { useEffect, useRef, useState } from "react";
import { CHARACTERS } from "../movements";
import { TICK } from "../rules/step";
import { startViewer, type Moment, type Viewer } from "../viewer";

const SPEEDS = [1, 0.5, 0.25, 0.1];

/** Developer mode: choose a character and a movement, and look at it from all sides. */
export function CharacterViewer({ onBack }: { onBack: () => void }) {
  const place = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const [character, setCharacter] = useState(CHARACTERS[0]);
  const [movement, setMovement] = useState(CHARACTERS[0].movements[0]);
  const [moment, setMoment] = useState<Moment | null>(null);
  const [speed, setSpeed] = useState(1);
  const [isPaused, setIsPaused] = useState(false);
  const [isBright, setIsBright] = useState(true);
  const [isBroken, setIsBroken] = useState(false);

  useEffect(() => {
    viewer.current = startViewer(place.current!, setMoment);
    setIsBroken(viewer.current === null);
    return () => viewer.current?.stop();
  }, []);
  useEffect(() => viewer.current?.show(character, movement), [character, movement]);
  useEffect(() => viewer.current?.setSpeed(isPaused ? 0 : speed), [isPaused, speed]);
  useEffect(() => viewer.current?.setBright(isBright), [isBright]);

  /** Stops the film and goes to this moment. */
  function goTo(tick: number): void {
    setIsPaused(true);
    viewer.current?.goTo(tick);
  }

  const tick = moment?.tick ?? 0;
  return (
    <main className="viewer">
      <div className="viewer-picture" ref={place} />
      {isBroken && <p className="message">Your browser can't show 3D graphics right now.</p>}

      <section className="viewer-list">
        <button onClick={onBack}>Back to the game</button>
        <div className="viewer-row">
          {CHARACTERS.map((choice) => (
            <button
              key={choice.name}
              aria-pressed={choice === character}
              onClick={() => {
                setCharacter(choice);
                setMovement(choice.movements[0]);
              }}
            >
              {choice.name}
            </button>
          ))}
        </div>
        {character.movements.map((choice) => (
          <button key={choice.name} aria-pressed={choice === movement} onClick={() => setMovement(choice)}>
            {choice.name}
          </button>
        ))}
      </section>

      <section className="viewer-film">
        <p>
          <strong>{movement.name}.</strong> {movement.about}
        </p>
        <input
          type="range"
          aria-label="Moment"
          min={0}
          max={Math.max(0, (moment?.ticks ?? 1) - 1)}
          value={tick}
          onChange={(event) => goTo(Number(event.target.value))}
        />
        <div className="viewer-row">
          <button onClick={() => setIsPaused(!isPaused)}>{isPaused ? "Play" : "Pause"}</button>
          <button onClick={() => goTo(tick - 1)}>One step back</button>
          <button onClick={() => goTo(tick + 1)}>One step on</button>
          {SPEEDS.map((choice) => (
            <button key={choice} aria-pressed={choice === speed} onClick={() => setSpeed(choice)}>
              {choice}×
            </button>
          ))}
          <button aria-pressed={isBright} onClick={() => setIsBright(!isBright)}>Bright light</button>
        </div>
        {moment && <p className="viewer-state">{describe(moment)}</p>}
        <p>Drag to turn, use the wheel to come closer, drag with the right button to move.</p>
      </section>
    </main>
  );
}

/** What the game rules say at this moment. */
function describe({ tick, state }: Moment): string {
  const { player, monsters: [monster] } = state;
  const time = (tick * TICK).toFixed(2);
  return `${time} s | explorer: ${player.mode}, health ${player.health} | monster: ${monster.mode}, ${monster.timer.toFixed(2)} s`;
}
