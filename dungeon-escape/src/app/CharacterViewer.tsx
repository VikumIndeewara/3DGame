"use client";

import { useEffect, useRef, useState } from "react";
import { CHARACTERS } from "../movements";
import { SLOTS, type Choice, type Who } from "../render/clips";
import { TICK } from "../rules/step";
import { startViewer, type Moment, type Viewer } from "../viewer";
import { COMBINED, fetchLibrary, fetchMove, saveChoice, sortMoves, type Library } from "./moveLibrary";

const SPEEDS = [1, 0.5, 0.25, 0.1];

interface Names {
  character: string;
  movement: string;
  /** A ready-made movement that is tried out instead. */
  move: Choice | null;
}

type Part = keyof Choice;
const PARTS: [part: Part, label: string][] = [["start", "Start"], ["main", "Main"], ["end", "End"]];

/**
 * Developer mode: choose a character and a movement, and look at it from all sides. You can also
 * try out every ready-made movement, and choose the ones that the game uses.
 */
export function CharacterViewer({ onBack }: { onBack: () => void }) {
  const place = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | null>(null);
  // Only the names are kept: after a change in the code, they lead to the new movements.
  const [names, setNames] = useState<Names>({ character: CHARACTERS[0].name, movement: CHARACTERS[0].movements[0].name, move: null });
  const character = CHARACTERS.find(({ name }) => name === names.character) ?? CHARACTERS[0];
  const movement = character.movements.find(({ name }) => name === names.movement) ?? character.movements[0];
  const shown = useRef({ names, tick: 0 });
  const [moment, setMoment] = useState<Moment | null>(null);
  const [speed, setSpeed] = useState(1);
  const [isPaused, setIsPaused] = useState(false);
  const [isBright, setIsBright] = useState(true);
  const [isBroken, setIsBroken] = useState(false);
  const { who } = character;
  const [libraries, setLibraries] = useState<Partial<Record<Who, Library>>>({});
  const [search, setSearch] = useState("");
  const [part, setPart] = useState<Part>("main"); // the part that the next click changes
  const [isArmed, setIsArmed] = useState(true);
  const [problem, setProblem] = useState("");
  const library = who && libraries[who];

  // startViewer is in every list: it is a new function when the code has changed, and only then
  // does React start the viewer again with the new code.
  useEffect(() => {
    viewer.current = startViewer(place.current!, (next) => {
      shown.current.tick = next.tick;
      setMoment(next);
    });
    setIsBroken(viewer.current === null);
    return () => viewer.current?.stop();
  }, [startViewer]);
  useEffect(() => {
    // The same movement again means that the code or the sword has changed: go on at the same moment.
    const goOn = (): void => {
      if (shown.current.names === names) viewer.current?.goTo(shown.current.tick);
      shown.current = { names, tick: shown.current.names === names ? shown.current.tick : 0 };
    };
    if (!who || names.move === null) {
      viewer.current?.show(character, movement);
      goOn();
      return;
    }
    let isOld = false;
    fetchMove(who, names.move).then(
      (move) => {
        if (isOld) return;
        viewer.current?.tryOut(who, { move, isArmed });
        goOn();
      },
      (error: Error) => isOld || setProblem(error.message),
    );
    return () => {
      isOld = true;
    };
  }, [startViewer, character, movement, names, who, isArmed]);
  useEffect(() => {
    if (!who) return;
    fetchLibrary(who).then(
      (loaded) => setLibraries((old) => ({ ...old, [who]: loaded })),
      (error: Error) => setProblem(error.message),
    );
  }, [who]);
  useEffect(() => viewer.current?.setSpeed(isPaused ? 0 : speed), [startViewer, isPaused, speed]);
  useEffect(() => viewer.current?.setBright(isBright), [startViewer, isBright]);

  /** Stops the film and goes to this moment. */
  function goTo(tick: number): void {
    setIsPaused(true);
    viewer.current?.goTo(tick);
  }

  /** The game uses this movement from now on. Null means the one made in code. */
  async function choose(slot: string, choice: Choice | null): Promise<void> {
    if (!who) return;
    setProblem("");
    try {
      const move = choice && (await fetchMove(who, choice));
      const choices = await saveChoice(who, slot, choice);
      viewer.current?.use(who, slot, move);
      setLibraries((old) => ({ ...old, [who]: { moves: old[who]?.moves ?? [], choices } }));
    } catch (error) {
      setProblem((error as Error).message);
    }
  }

  const slots = who ? Object.entries(SLOTS[who]) : [];
  const usesOf = (name: string): string[] =>
    slots.filter(([slot]) => Object.values(library?.choices[slot] ?? {}).includes(name)).map(([, label]) => label);
  // "Swing 1: down across" shows the movement of "Swing 1".
  const slot = slots.find(([, label]) => movement.name.startsWith(label))?.[0];
  const used = slot && library?.choices[slot];
  const isFound = (name: string): boolean => readable(name).toLowerCase().includes(search.trim().toLowerCase());
  const sections = sortMoves(library?.moves.filter(({ name }) => isFound(name)) ?? []);
  const known = new Set(library?.moves.map(({ name }) => name));
  const combined = COMBINED.filter((choice) => Object.values(choice).every((name) => known.has(name)) && isFound(nameOf(choice)));

  /** Shows a movement, or puts it into the chosen part of the one that is shown. */
  function tryOut(name: string): void {
    // Clicking the same start or end again takes it away.
    const next = part !== "main" && names.move?.[part] === name ? undefined : name;
    setNames({ ...names, move: names.move ? { ...names.move, [part]: next } : { main: name } });
  }
  function tryAll(move: Choice): void {
    setPart("main");
    setNames({ ...names, move });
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
                setPart("main");
                setNames({ character: choice.name, movement: choice.movements[0].name, move: null });
              }}
            >
              {choice.name}
            </button>
          ))}
        </div>
        <h2>In the game</h2>
        {character.movements.map((choice) => (
          <button
            key={choice.name}
            aria-pressed={choice === movement && names.move === null}
            onClick={() => {
              setPart("main");
              setNames({ character: character.name, movement: choice.name, move: null });
            }}
          >
            {choice.name}
          </button>
        ))}
      </section>

      {library && (
        <section className="viewer-list viewer-moves">
          <h2>Ready-made movements</h2>
          {library.moves.length === 0 && <p>There are none yet. Run npm run movements, then reload this page.</p>}
          <input type="search" placeholder="Search, for example sword" aria-label="Search the movements" value={search} onChange={(event) => setSearch(event.target.value)} />
          {combined.length > 0 && (
            <details open>
              <summary>Combined ({combined.length})</summary>
              {combined.map((choice) => (
                <button key={nameOf(choice)} aria-pressed={isSame(choice, names.move)} onClick={() => tryAll(choice)}>
                  {nameOf(choice)}
                </button>
              ))}
            </details>
          )}
          {sections.map(({ name: section, moves }) => (
            <details key={section} open>
              <summary>{section} ({moves.length})</summary>
              {moves.map(({ name }) => (
                <button key={name} aria-pressed={names.move?.[part] === name} onClick={() => tryOut(name)}>
                  {readable(name)}
                  {usesOf(name).length > 0 && <small>Used for: {usesOf(name).join(", ")}</small>}
                </button>
              ))}
            </details>
          ))}
        </section>
      )}

      <section className="viewer-film">
        {names.move === null ? (
          <p>
            <strong>{movement.name}.</strong> {movement.about}
            {slot && library && ` Now it is ${used ? `the ready-made "${nameOf(used)}"` : "made in code"}.`}
          </p>
        ) : (
          <>
            <p>
              <strong>{nameOf(names.move)}.</strong> To add a start or an end, click it here and then a movement on the right.
            </p>
            <div className="viewer-row">
              {PARTS.map(([id, label]) => (
                <button key={id} aria-pressed={part === id} onClick={() => setPart(id)}>
                  {label}: {names.move?.[id] ? readable(names.move[id]) : "none"}
                </button>
              ))}
              {(names.move.start || names.move.end) && <button onClick={() => tryAll({ main: names.move!.main })}>Only the main part</button>}
            </div>
            <p>Use it in the game for:</p>
            <div className="viewer-row">
              {slots.map(([id, label]) => {
                const isUsed = isSame(library?.choices[id], names.move);
                return (
                  <button key={id} aria-pressed={isUsed} title={isUsed ? "Click again to go back to the one made in code" : undefined} onClick={() => choose(id, isUsed ? null : names.move)}>
                    {label}
                  </button>
                );
              })}
            </div>
          </>
        )}
        {problem && <p role="alert" className="viewer-problem">{problem}</p>}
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
          {names.move === null && slot && used && (
            <>
              <button onClick={() => tryAll(used)}>Change it</button>
              <button onClick={() => choose(slot, null)}>Use the one made in code</button>
            </>
          )}
          {names.move !== null && who === "monster" && (
            <button aria-pressed={isArmed} onClick={() => setIsArmed(!isArmed)}>Sword in hand</button>
          )}
          <button aria-pressed={isBright} onClick={() => setIsBright(!isBright)}>Bright light</button>
        </div>
        {moment && <p className="viewer-state">{describe(moment)}</p>}
        <p>Drag to turn, use the wheel to come closer, drag with the right button to move.</p>
      </section>
    </main>
  );
}

/** "Jog_Fwd_Loop" becomes "Jog Fwd". */
function readable(name: string): string {
  return name.replace("_Loop", "").replaceAll("_", " ");
}

/** "Jump Start + Jump + Jump Land" */
const nameOf = ({ start, main, end }: Choice): string =>
  [start, main, end].filter((name) => name !== undefined).map(readable).join(" + ");

const isSame = (a: Choice | null | undefined, b: Choice | null | undefined): boolean => Boolean(a && b) && nameOf(a!) === nameOf(b!);

/** What the game rules say at this moment. */
function describe({ tick, state }: Moment): string {
  const { player, monsters: [monster] } = state;
  const time = (tick * TICK).toFixed(2);
  return `${time} s | explorer: ${player.mode}, health ${player.health} | monster: ${monster.mode}, ${monster.timer.toFixed(2)} s`;
}
