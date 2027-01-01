import * as THREE from "three";
import type { Look } from "../input/mouse";
import type { Input } from "../rules/state";

const LOWEST = 0.15; // tiles above the floor; any lower, and the picture would show what is below it
const SPEED = { normal: 4, fast: 12 }; // tiles per second

export interface FreeCamera {
  /**
   * Flies on and puts the camera there. Forward goes where you look, also up or down, until it
   * reaches the floor. Run is faster, leap goes straight up and sneak straight down.
   */
  move(camera: THREE.Camera, input: Input, look: Look, dt: number): void;
  /** Begins again where the normal camera is. */
  reset(): void;
  place(): [number, number, number] | null;
}

/** A camera that flies anywhere, also through walls, but not through the floor. */
export function createFreeCamera(start: [number, number, number] | null = null): FreeCamera {
  let place = start && new THREE.Vector3(...start);
  const ahead = new THREE.Vector3();
  return {
    move(camera, input, look, dt) {
      place ??= camera.position.clone();
      const way = (input.run ? SPEED.fast : SPEED.normal) * dt;
      const level = Math.cos(look.pitch);
      const [x, z] = [Math.sin(look.yaw), Math.cos(look.yaw)];
      ahead.set(x * level, -Math.sin(look.pitch), z * level);

      // The input is a direction on the floor. Split it into forwards and sideways, and tilt
      // the forwards part to where the camera looks.
      const forwards = input.moveX * x + input.moveZ * z;
      place.x += (input.moveX - forwards * x) * way;
      place.z += (input.moveZ - forwards * z) * way;
      place.addScaledVector(ahead, forwards * way);
      place.y += (Number(input.leap) - Number(input.sneak)) * way;
      place.y = Math.max(LOWEST, place.y);

      camera.position.copy(place);
      camera.lookAt(ahead.add(place));
    },
    reset() {
      place = null;
    },
    place: () => (place ? [place.x, place.y, place.z] : null),
  };
}
