import * as THREE from "three";
import type { Look } from "../input/mouse";
import type { Level } from "../rules/level";
import type { GameState } from "../rules/state";
import { createExplorer, createMonsterModel } from "./actors";
import { createFollowCamera, type FollowCamera } from "./camera";
import { createItems } from "./items";
import { createWorld } from "./world";

export interface View {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Draws the moment between two ticks. `blend` goes from 0 (previous) to 1 (current). */
  update(previous: GameState, current: GameState, blend: number, look: Look, time: number, dt: number): void;
  /** Frees the graphics memory. Call this when the level is no longer shown. */
  dispose(): void;
}

/** Everything in 3D for one level. The camera follows the explorer, unless you pass another one. */
export function createView(level: Level, follow: FollowCamera = createFollowCamera(level)): View {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#0b1020");

  const world = createWorld(level);
  const explorer = createExplorer();
  const items = createItems(level);
  const monsters = level.monsters.map(createMonsterModel);
  scene.add(world.object, explorer.object, items.object, ...monsters.map((monster) => monster.object));

  const { camera, update: updateCamera } = follow;

  return {
    scene,
    camera,
    update(previous, current, blend, look, time, dt) {
      explorer.update(previous.player, current.player, blend, dt);
      monsters.forEach((monster, i) => {
        monster.update(previous.monsters[i], current.monsters[i], blend, dt);
      });
      updateCamera(explorer.object.position, current, look, dt);
      items.update(current, time, dt);
      world.animate(time);
    },
    dispose() {
      scene.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
          child.material.dispose();
        }
        if (child instanceof THREE.InstancedMesh || child instanceof THREE.Light) child.dispose();
      });
    },
  };
}
