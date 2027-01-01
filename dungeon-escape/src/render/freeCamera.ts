import * as THREE from "three";
import type { Look } from "../input/mouse";
import type { Input } from "../rules/state";

const SPEED = { normal: 4, fast: 12 }; // tiles per second

export interface FreeCamera {
  /** Flies on and puts the camera there. Run is faster, leap goes up and sneak goes down. */
  move(camera: THREE.Camera, input: Input, look: Look, dt: number): void;
  /** Begins again where the normal camera is. */
  reset(): void;
}

/** A camera that flies anywhere, also through walls. */
export function createFreeCamera(): FreeCamera {
  let place: THREE.Vector3 | null = null;
  const ahead = new THREE.Vector3();
  return {
    move(camera, input, look, dt) {
      place ??= camera.position.clone();
      const way = (input.run ? SPEED.fast : SPEED.normal) * dt;
      place.x += input.moveX * way;
      place.z += input.moveZ * way;
      place.y += (Number(input.leap) - Number(input.sneak)) * way;

      const level = Math.cos(look.pitch);
      ahead.set(Math.sin(look.yaw) * level, -Math.sin(look.pitch), Math.cos(look.yaw) * level);
      camera.position.copy(place);
      camera.lookAt(ahead.add(place));
    },
    reset() {
      place = null;
    },
  };
}
