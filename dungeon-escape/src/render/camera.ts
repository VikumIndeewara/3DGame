import * as THREE from "three";
import type { Look } from "../input/mouse";
import type { Level } from "../rules/level";
import type { GameState } from "../rules/state";
import { isSolid } from "../rules/tiles";
import { WALL_HEIGHT } from "./world";

const DISTANCE = 3.4; // from the explorer to the camera, in tiles
const TARGET_HEIGHT = 0.6; // look at the explorer's head, not the feet
const WALL_MARGIN = 0.1; // how far above a wall the view must pass
const STEEPEST = 1.5; // almost straight down

export interface FollowCamera {
  camera: THREE.PerspectiveCamera;
  update(target: THREE.Vector3, state: GameState, look: Look, dt: number): void;
}

export function createFollowCamera(level: Level): FollowCamera {
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 200);
  const [startX, startZ] = level.start;
  const center = new THREE.Vector3(startX, TARGET_HEIGHT, startZ);
  let pitch: number | null = null;

  return {
    camera,
    update(target, state, look, dt) {
      // Glide after the explorer instead of being stuck to them.
      const follow = 1 - Math.exp(-12 * dt);
      center.x += (target.x - center.x) * follow;
      center.z += (target.z - center.z) * follow;

      // Rise quickly when a wall is in the way, and sink back slowly.
      const wanted = findClearPitch(state, target.x, target.z, look);
      pitch ??= wanted;
      pitch += (wanted - pitch) * (1 - Math.exp(-(wanted > pitch ? 14 : 4) * dt));

      const back = Math.cos(pitch) * DISTANCE;
      camera.position.set(
        center.x - Math.sin(look.yaw) * back,
        center.y + Math.sin(pitch) * DISTANCE,
        center.z - Math.cos(look.yaw) * back,
      );
      camera.lookAt(center);
    },
  };
}

/** The lowest tilt, starting from the one the player chose, that no wall or closed door blocks. */
export function findClearPitch(state: GameState, x: number, z: number, look: Look): number {
  let pitch = look.pitch;
  while (pitch < STEEPEST && !isClear(state, x, z, look.yaw, pitch)) pitch += 0.03;
  return Math.min(pitch, STEEPEST);
}

/** Walks along the line from the explorer to the camera, looking for a wall. */
function isClear(state: GameState, x: number, z: number, yaw: number, pitch: number): boolean {
  const length = Math.cos(pitch) * DISTANCE;
  for (let along = 0; along <= length; along += 0.01) {
    const height = TARGET_HEIGHT + Math.tan(pitch) * along;
    if (height > WALL_HEIGHT + WALL_MARGIN) return true; // above every wall from here on
    if (isSolid(state, x - Math.sin(yaw) * along, z - Math.cos(yaw) * along)) return false;
  }
  return true;
}
