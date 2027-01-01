import type * as THREE from "three";
import { createSound } from "./audio/sound";
import { createDeveloper } from "./developer";
import { createKeyboard } from "./input/keyboard";
import { createMouseLook } from "./input/mouse";
import { loadLevels } from "./loadLevels";
import { loadRecord, saveTime } from "./records";
import { createEffects } from "./render/effects";
import { createHud } from "./render/hud";
import { createRenderer, removeRenderer } from "./render/renderer";
import { createView } from "./render/view";
import type { Level } from "./rules/level";
import { createGame } from "./rules/state";
import { step, TICK } from "./rules/step";
import { keepGame, takeGame } from "./savedGame";
import { keyOf, loadSettings, nameKey, saveSettings } from "./settings";
import { findStarTimes } from "./stars";

/** After a long pause (such as a hidden tab), catch up by at most this many seconds. */
const MAX_FRAME = 0.1;

/** The ways out of a game. */
export interface Exits {
  onLeave: () => void;
  onMenu: () => void;
  /** Developer mode only: opens the character viewer. Gets the level being played, counted from 0. */
  onCharacters?: (levelIndex: number) => void;
}

/**
 * Starts the game with one new level. If there is none, it plays the ready-made levels,
 * beginning with number `startAt` (counted from 0). Calls `onLeave` when the player wants
 * another dungeon, and `onMenu` for the main menu. `isDeveloper` adds tools for testing.
 * Returns a function that stops the game and removes everything it added to the page.
 */
export function startGame(newLevel: Level | null, startAt: number, exits: Exits, isDeveloper = false): () => void {
  // One signal for "the game is over": everything that has to be cleaned up listens to it.
  const stop = new AbortController();
  void loadAndPlay(newLevel, startAt, exits, isDeveloper, stop.signal);
  return () => stop.abort();
}

async function loadAndPlay(
  newLevel: Level | null,
  startAt: number,
  exits: Exits,
  isDeveloper: boolean,
  stopped: AbortSignal,
): Promise<void> {
  const levels = newLevel ? [newLevel] : await loadLevels();
  if (stopped.aborted) return; // stopped before the levels were there

  if (levels.length === 0) {
    showMessage("No level could be loaded. Press F12 and open the Console tab to see why.", stopped);
    return;
  }
  const renderer = createRenderer();
  if (!renderer) {
    showMessage(
      "Your browser can't show 3D graphics right now. Restart the browser, or turn on graphics " +
        "acceleration in its settings, and open this page again.",
      stopped,
    );
    return;
  }
  play(levels, newLevel !== null, levels[startAt] ? startAt : 0, renderer, exits, isDeveloper, stopped);
}

function play(
  levels: Level[],
  isNewLevel: boolean,
  startAt: number,
  renderer: THREE.WebGLRenderer,
  exits: Exits,
  isDeveloper: boolean,
  stopped: AbortSignal,
): void {
  document.body.appendChild(renderer.domElement);
  const effects = createEffects(renderer);

  let settings = loadSettings();
  const { keys } = settings;
  const keyboard = createKeyboard(keys, stopped);
  const mouse = createMouseLook(renderer.domElement, stopped);
  // After a change in the code, developer mode goes on with the same game.
  const kept = isDeveloper ? takeGame(levels) : null;
  const developer = isDeveloper ? createDeveloper(keys, mouse, stopped, kept?.tools) : null;
  let isLeaving = false;
  const ways: Exits = {
    ...exits,
    onLeave: () => leave(exits.onLeave),
    onMenu: () => leave(exits.onMenu),
  };
  function leave(go: () => void): void {
    isLeaving = true;
    go();
  }
  const sound = createSound(settings, stopped);
  const hud = createHud({ onRestart: restart, onNext: nextLevel, ...ways }, { use: nameKey(keys.use), mute: nameKey(keys.mute) });
  hud.setSound(!settings.isMuted);

  let levelIndex = startAt;
  if (kept) {
    levelIndex = kept.levelIndex;
    levels[levelIndex] = kept.state.level; // the same object, because the view recognizes keys by it
    Object.assign(mouse.look, kept.look);
  }
  let view = createView(levels[levelIndex]);
  let current = kept?.state ?? createGame(levels[levelIndex]);
  let previous = current;
  let lastTime = performance.now() / 1000;
  let unplayed = 0; // real time that has passed but not been played yet

  function fitToWindow(): void {
    view.camera.aspect = window.innerWidth / window.innerHeight;
    view.camera.updateProjectionMatrix();
    effects.setSize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener("resize", fitToWindow, { signal: stopped });

  function showLevel(): void {
    const { name } = levels[levelIndex];
    const isLast = levelIndex === levels.length - 1;
    if (isNewLevel) hud.setLevel(name, null, "New dungeon (B)");
    else hud.setLevel(`Level ${levelIndex + 1}: ${name}`, isLast ? "Back to level 1 (N)" : "Next level (N)", "All levels (B)");
    hud.setTimes(findStarTimes(levels[levelIndex]), loadRecord(levels[levelIndex]));
    fitToWindow();
  }
  showLevel();
  if (kept) {
    const { ready } = view;
    void ready.then(() => {
      // Bring the characters into their pose, also while the game is paused.
      if (stopped.aborted || view.ready !== ready) return;
      for (let i = 0; i < 10; i++) view.update(current, current, 1, mouse.look, 0, 0.1);
    });
  }

  function restart(): void {
    if (current.status === "playing" && !developer) return;
    current = createGame(levels[levelIndex]);
    previous = current;
    hud.setTimes(findStarTimes(levels[levelIndex]), loadRecord(levels[levelIndex]));
    mouse.look.yaw = 0; // behind the explorer again
    mouse.capture();
  }

  function nextLevel(): void {
    if ((current.status !== "won" && !developer) || isNewLevel) return;
    levelIndex = (levelIndex + 1) % levels.length; // after the last level comes the first
    view.dispose();
    view = createView(levels[levelIndex]);
    showLevel();
    if (developer) {
      developer.reset();
      // So that the same level is there again after the page is reloaded.
      window.history.replaceState(null, "", `?dev=${levelIndex + 1}`);
    }
    restart();
  }

  window.addEventListener(
    "keydown",
    (event) => {
      if (event.code === "KeyR") restart();
      if (event.code === "KeyN") nextLevel();
      if (developer && event.code === "KeyV") {
        mouse.release();
        exits.onCharacters?.(levelIndex);
      }
      if (developer && keyOf(event) === keys.use && !event.repeat) {
        current = developer.place(current, view.camera);
        previous = current;
      }
      if (event.code === "KeyB" && current.status !== "playing") ways.onLeave();
      if (keyOf(event) === keys.mute && !event.repeat) {
        settings = { ...settings, isMuted: !settings.isMuted };
        saveSettings(settings);
        sound.setMuted(settings.isMuted);
        hud.setSound(!settings.isMuted);
      }
    },
    { signal: stopped },
  );

  renderer.setAnimationLoop((milliseconds) => {
    const time = milliseconds / 1000;
    const frame = Math.min(Math.max(time - lastTime, 0), MAX_FRAME);
    lastTime = time;

    // Play as many whole ticks as fit into the time that has passed.
    const speed = developer?.speed() ?? 1;
    unplayed += frame * speed;
    while (unplayed >= TICK) {
      previous = current;
      const input = keyboard.read(mouse.look.yaw);
      current = step(current, developer?.steer(input) ?? input, TICK);
      current = developer?.protect(previous, current) ?? current;
      sound.playChanges(previous, current);
      unplayed -= TICK;
      if (previous.status === "playing" && current.status !== "playing") {
        mouse.release(); // give the cursor back for the buttons
        if (current.status === "won" && !developer) saveTime(current.level, current.time);
      }
    }

    view.update(previous, current, unplayed / TICK, mouse.look, time, frame * speed);
    if (developer) {
      view.setFog(!developer.isGod());
      developer.moveCamera(view.camera, keyboard.read(mouse.look.yaw), frame);
    }
    hud.update(current);
    effects.render(view.scene, view.camera);
  });

  stopped.addEventListener("abort", () => {
    if (developer && !isLeaving) keepGame({ state: current, look: { ...mouse.look }, tools: developer.tools() });
    hud.remove();
    view.dispose();
    effects.dispose();
    removeRenderer(renderer);
  });
}

function showMessage(text: string, stopped: AbortSignal): void {
  const message = document.createElement("p");
  message.className = "message";
  message.textContent = text;
  document.body.append(message);
  stopped.addEventListener("abort", () => message.remove());
}
