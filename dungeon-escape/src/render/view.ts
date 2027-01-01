import * as THREE from "three";
import type { Look } from "../input/mouse";
import type { Level } from "../rules/level";
import type { GameState } from "../rules/state";
import { createExplorer, createMonsterModel } from "./actors";
import { createFollowCamera, type FollowCamera } from "./camera";
import type { MoveControl, Who } from "./clips";
import { createItems } from "./items";
import { createWorld } from "./world";

const DARKNESS = "#0b1020";
const FOG = { from: 7, to: 26 }; // tiles from the camera

export interface View {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Resolves when all characters are loaded. */
  ready: Promise<unknown>;
  /** Draws the moment between two ticks. `blend` goes from 0 (previous) to 1 (current). */
  update(previous: GameState, current: GameState, blend: number, look: Look, time: number, dt: number): void;
  /** For the character viewer. Null until the 3D model is there. */
  moves(who: Who): MoveControl | null;
  /** Shows or hides the fog. */
  setFog(isVisible: boolean): void;
  /** Frees the graphics memory. Call this when the level is no longer shown. */
  dispose(): void;
}

/**
 * Everything in 3D for one level. The camera follows the explorer, unless you pass another one.
 * That one sees the whole map from far away, so it gets no fog.
 */
export function createView(level: Level, mapCamera?: FollowCamera): View {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(DARKNESS);
  const fog = new THREE.Fog(DARKNESS, FOG.from, FOG.to);
  if (!mapCamera) scene.fog = fog; // far away things fade into the dark

  const world = createWorld(level);
  const explorer = createExplorer();
  const items = createItems(level);
  const monsters = level.monsters.map(createMonsterModel);
  scene.add(world.object, explorer.object, items.object, ...monsters.map((monster) => monster.object));

  const { camera, update: updateCamera } = mapCamera ?? createFollowCamera(level);

  return {
    scene,
    camera,
    ready: Promise.all([explorer.ready, ...monsters.map((monster) => monster.ready)]),
    update(previous, current, blend, look, time, dt) {
      explorer.update(previous, current, blend, dt);
      monsters.forEach((monster, i) => {
        monster.update(previous.monsters[i], current.monsters[i], blend, dt);
      });
      updateCamera(explorer.object.position, current, look, dt);
      items.update(current, time, dt);
      world.animate(time);
    },
    moves: (who) => (who === "explorer" ? explorer : monsters[0]).moves(),
    setFog(isVisible) {
      // Taking the fog away would stop the game for a moment, so push it very far instead.
      fog.near = isVisible ? FOG.from : 1000;
      fog.far = isVisible ? FOG.to : 2000;
    },
    dispose() {
      scene.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
          child.material.dispose();
        }
        if (child instanceof THREE.SkinnedMesh) child.skeleton.dispose();
        if (child instanceof THREE.InstancedMesh || child instanceof THREE.Light) child.dispose();
      });
    },
  };
}
