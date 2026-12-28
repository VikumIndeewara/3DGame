import type { Input } from "../rules/state";
import { keyOf, type Action, type Settings } from "../settings";

/** Remembers which keys are held and turns them into an Input, until the game is stopped. */
export function createKeyboard(keys: Settings["keys"], stopped: AbortSignal): { read(yaw: number): Input } {
  const held = new Set<string>();

  // This is the physical key, so Shift or Caps Lock doesn't change it.
  window.addEventListener("keydown", (event) => held.add(keyOf(event)), { signal: stopped });
  window.addEventListener("keyup", (event) => held.delete(keyOf(event)), { signal: stopped });
  // We never hear about keys released in another window, so forget them all.
  window.addEventListener("blur", () => held.clear(), { signal: stopped });

  const isHeld = (action: Action): boolean => held.has(keys[action]);

  return {
    /** `yaw` is where the camera looks, so "forward" always moves away from the camera. */
    read(yaw) {
      const forward = Number(isHeld("forward")) - Number(isHeld("back"));
      const right = Number(isHeld("right")) - Number(isHeld("left"));
      return {
        moveX: forward * Math.sin(yaw) - right * Math.cos(yaw),
        moveZ: forward * Math.cos(yaw) + right * Math.sin(yaw),
        run: isHeld("run"),
        sneak: isHeld("sneak"),
        use: isHeld("use"),
        leap: isHeld("leap"),
      };
    },
  };
}
