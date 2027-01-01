import type { Camera } from "three";
import type { MouseLook } from "./input/mouse";
import { createFreeCamera } from "./render/freeCamera";
import type { GameState, Input } from "./rules/state";
import { isSolid } from "./rules/tiles";
import type { Tools } from "./savedGame";
import { nameKey, type Settings } from "./settings";

// Developer mode: tools for testing the game. Only for `npm run dev`, with ?dev in the address.

const SLOW = 0.2;
const STILL: Input = { moveX: 0, moveZ: 0, run: false, sneak: false, use: false, leap: false };

export interface Developer {
  /** True while the camera flies freely. The explorer then stands still and can't be hurt. */
  isGod(): boolean;
  /** How fast the game runs: 1 is normal, 0 is paused. */
  speed(): number;
  /** What the explorer does. In god mode the keys move the camera instead. */
  steer(input: Input): Input;
  /** Undoes the harm of the last tick in god mode. */
  protect(previous: GameState, current: GameState): GameState;
  /** Puts the explorer on the floor below the camera, if there is any. */
  place(state: GameState, camera: Camera): GameState;
  moveCamera(camera: Camera, input: Input, dt: number): void;
  /** Call this when another level begins. */
  reset(): void;
  /** Which tools are on, to go on with them after the code has changed. */
  tools(): Tools;
}

const OFF: Tools = { isGod: false, isPaused: false, isSlow: false, camera: null };

export function createDeveloper(
  keys: Settings["keys"],
  mouse: MouseLook,
  stopped: AbortSignal,
  before: Tools = OFF,
): Developer {
  let { isGod, isPaused, isSlow } = before;
  const camera = createFreeCamera(before.camera);
  mouse.setFree(isGod);

  const panel = document.createElement("div");
  panel.className = "developer";
  document.body.append(panel);
  stopped.addEventListener("abort", () => panel.remove());

  function show(): void {
    const key = (action: keyof Settings["keys"]): string => nameKey(keys[action]);
    const lines = [
      "DEVELOPER MODE",
      `G  God mode: ${isGod ? "ON" : "off"}`,
      `P  Pause: ${isPaused ? "ON" : "off"}`,
      `T  Slow motion: ${isSlow ? "ON" : "off"}`,
      "R  Start again",
      "N  Next level",
      "V  Look at the characters",
    ];
    if (isGod) {
      lines.push(
        "",
        `${key("forward")} ${key("left")} ${key("back")} ${key("right")}  Fly where you look`,
        `${key("leap")} / ${key("sneak")}  Straight up / down`,
        `${key("run")}  Faster`,
        `${key("use")}  Put the explorer below me`,
      );
    }
    panel.textContent = lines.join("\n");
  }
  show();

  window.addEventListener(
    "keydown",
    (event) => {
      if (event.repeat) return;
      if (event.code === "KeyG") {
        isGod = !isGod;
        mouse.setFree(isGod);
        camera.reset();
      } else if (event.code === "KeyP") isPaused = !isPaused;
      else if (event.code === "KeyT") isSlow = !isSlow;
      else return;
      show();
    },
    { signal: stopped },
  );

  return {
    isGod: () => isGod,
    speed: () => (isPaused ? 0 : isSlow ? SLOW : 1),
    steer: (input) => (isGod ? STILL : input),
    protect(previous, current) {
      if (!isGod || current.status === "won") return current;
      const player = { ...current.player, health: previous.player.health, safeTime: 0 };
      return { ...current, player, status: previous.status };
    },
    place(state, { position }) {
      const x = Math.round(position.x);
      const z = Math.round(position.z);
      if (!isGod || state.status !== "playing" || isSolid(state, x, z)) return state;
      return { ...state, player: { ...state.player, x, z, leap: null } };
    },
    moveCamera(view, input, dt) {
      if (isGod) camera.move(view, input, mouse.look, dt);
    },
    reset: camera.reset,
    tools: () => ({ isGod, isPaused, isSlow, camera: camera.place() }),
  };
}
