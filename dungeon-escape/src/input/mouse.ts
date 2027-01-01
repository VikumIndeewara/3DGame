/** Where the player is looking, in radians. */
export interface Look {
  /** Turn left or right. 0 looks towards +z, the same as `facing` in the rules. */
  yaw: number;
  /** Tilt. 0 is level with the ground; a bigger number looks down from higher up. */
  pitch: number;
}

const SENSITIVITY = 0.0025; // radians per pixel of mouse movement
const MIN_PITCH = 0.25;
const MAX_PITCH = 1.3;
const FREE_PITCH = 1.55; // almost straight up or down

export interface MouseLook {
  look: Look;
  /** Hides the cursor and starts turning the camera. */
  capture(): void;
  /** Gives the cursor back. */
  release(): void;
  /** Lets you look up and down without limits, for a camera that flies. */
  setFree(isFree: boolean): void;
}

/** Click the canvas to look around with the mouse; press Esc to get the cursor back. */
export function createMouseLook(canvas: HTMLCanvasElement, stopped: AbortSignal): MouseLook {
  const look: Look = { yaw: 0, pitch: 0.6 };
  let isFree = false;

  function tilt(pitch: number): void {
    look.pitch = isFree
      ? Math.min(FREE_PITCH, Math.max(-FREE_PITCH, pitch))
      : Math.min(MAX_PITCH, Math.max(MIN_PITCH, pitch));
  }

  function capture(): void {
    // The browser may refuse, for example right after Esc. Clicking again then works.
    Promise.resolve(canvas.requestPointerLock()).catch(() => {});
  }
  canvas.addEventListener("click", capture);

  function turn(event: MouseEvent): void {
    if (document.pointerLockElement !== canvas) return;
    look.yaw -= event.movementX * SENSITIVITY;
    tilt(look.pitch + event.movementY * SENSITIVITY);
  }
  document.addEventListener("mousemove", turn, { signal: stopped });

  return {
    look,
    capture,
    release: () => document.exitPointerLock(),
    setFree(free) {
      isFree = free;
      tilt(look.pitch);
    },
  };
}
