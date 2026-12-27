import * as THREE from "three";
import { createSound } from "./audio/sound";
import { createKeyboard } from "./input/keyboard";
import { createMouseLook } from "./input/mouse";
import { loadLevels } from "./loadLevels";
import { createHud } from "./render/hud";
import { createView } from "./render/view";
import type { Level } from "./rules/level";
import { createGame } from "./rules/state";
import { step, TICK } from "./rules/step";

/** After a long pause (such as a hidden tab), catch up by at most this many seconds. */
const MAX_FRAME = 0.1;

function startGame(levels: Level[], renderer: THREE.WebGLRenderer): void {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  document.body.appendChild(renderer.domElement);

  const keyboard = createKeyboard();
  const mouse = createMouseLook(renderer.domElement);
  const sound = createSound();
  const hud = createHud({ onRestart: restart, onNext: nextLevel });

  let levelIndex = chooseFirstLevel(levels.length);
  let view = createView(levels[levelIndex]);
  let current = createGame(levels[levelIndex]);
  let previous = current;
  let lastTime = performance.now() / 1000;
  let unplayed = 0; // real time that has passed but not been played yet

  function fitToWindow(): void {
    view.camera.aspect = window.innerWidth / window.innerHeight;
    view.camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener("resize", fitToWindow);

  function showLevel(): void {
    const isLast = levelIndex === levels.length - 1;
    hud.setLevel(`Level ${levelIndex + 1}: ${levels[levelIndex].name}`, isLast);
    fitToWindow();
  }
  showLevel();

  function restart(): void {
    if (current.status === "playing") return;
    current = createGame(levels[levelIndex]);
    previous = current;
    mouse.look.yaw = 0; // behind the explorer again
    mouse.capture();
  }

  function nextLevel(): void {
    if (current.status !== "won") return;
    levelIndex = (levelIndex + 1) % levels.length; // after the last level comes the first
    view.dispose();
    view = createView(levels[levelIndex]);
    showLevel();
    restart();
  }

  window.addEventListener("keydown", (event) => {
    if (event.code === "KeyR") restart();
    if (event.code === "KeyN") nextLevel();
    if (event.code === "KeyM" && !event.repeat) hud.setSound(sound.toggle());
  });

  renderer.setAnimationLoop((milliseconds) => {
    const time = milliseconds / 1000;
    const frame = Math.min(Math.max(time - lastTime, 0), MAX_FRAME);
    lastTime = time;

    // Play as many whole ticks as fit into the time that has passed.
    unplayed += frame;
    while (unplayed >= TICK) {
      previous = current;
      current = step(current, keyboard.read(mouse.look.yaw), TICK);
      sound.playChanges(previous, current);
      unplayed -= TICK;
      // The game has just ended: give the cursor back for the buttons.
      if (previous.status === "playing" && current.status !== "playing") mouse.release();
    }

    view.update(previous, current, unplayed / TICK, mouse.look, time, frame);
    hud.update(current);
    renderer.render(view.scene, view.camera);
  });
}

/** Returns null if the browser can't show 3D graphics, for example when they are turned off. */
function createRenderer(): THREE.WebGLRenderer | null {
  try {
    return new THREE.WebGLRenderer({ antialias: true });
  } catch {
    return null; // Three.js has already written the reason to the console
  }
}

function showMessage(text: string): void {
  const message = document.createElement("p");
  message.className = "message";
  message.textContent = text;
  document.body.append(message);
}

/** Adding ?level=2 to the address starts at level 2, which is handy for testing. */
function chooseFirstLevel(count: number): number {
  const wanted = Number(new URLSearchParams(window.location.search).get("level"));
  return Number.isInteger(wanted) && wanted >= 1 && wanted <= count ? wanted - 1 : 0;
}

const levels = await loadLevels();
const renderer = createRenderer();
if (levels.length === 0) {
  showMessage("No level could be loaded. Press F12 and open the Console tab to see why.");
} else if (!renderer) {
  showMessage(
    "Your browser can't show 3D graphics right now. Restart the browser, or turn on graphics " +
      "acceleration in its settings, and open this page again.",
  );
} else {
  startGame(levels, renderer);
}
