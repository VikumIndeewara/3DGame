import type { Input } from "../rules/state";

/** Remembers which keys are held and turns them into an Input, until the game is stopped. */
export function createKeyboard(stopped: AbortSignal): { read(yaw: number): Input } {
  const held = new Set<string>();

  // `code` is the physical key, so Shift or Caps Lock doesn't change it.
  window.addEventListener("keydown", (event) => held.add(event.code), { signal: stopped });
  window.addEventListener("keyup", (event) => held.delete(event.code), { signal: stopped });
  // We never hear about keys released in another window, so forget them all.
  window.addEventListener("blur", () => held.clear(), { signal: stopped });

  const isHeld = (code: string): number => (held.has(code) ? 1 : 0);

  return {
    /** `yaw` is where the camera looks, so W always moves away from the camera. */
    read(yaw) {
      const forward = isHeld("KeyW") - isHeld("KeyS");
      const right = isHeld("KeyD") - isHeld("KeyA");
      return {
        moveX: forward * Math.sin(yaw) - right * Math.cos(yaw),
        moveZ: forward * Math.cos(yaw) + right * Math.sin(yaw),
        run: held.has("ShiftLeft") || held.has("ShiftRight"),
        sneak: held.has("KeyC"),
        use: held.has("KeyE"),
        leap: held.has("Space"),
      };
    },
  };
}
