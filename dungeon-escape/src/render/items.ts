import * as THREE from "three";
import type { Color, Level } from "../rules/level";
import type { GameState } from "../rules/state";

/** The screen colour for each key and door colour. Also used by the HUD. */
export const COLOR_HEX: Record<Color, string> = {
  gold: "#ffc83d",
  blue: "#4aa8ff",
  red: "#ff5a4a",
  green: "#5ddb6a",
};

const DOOR_HEIGHT = 0.9;

export interface Items {
  object: THREE.Group;
  update(state: GameState, seconds: number, dt: number): void;
}

export function createItems(level: Level): Items {
  const object = new THREE.Group();

  const keys = level.keys.map((item) => {
    const model = createKey(item.color);
    model.position.set(item.at[0], 0, item.at[1]);
    object.add(model);
    return { item, model };
  });

  const doors = level.doors.map(({ color, at }) => {
    const model = createDoor(color);
    model.position.set(at[0], 0, at[1]);
    object.add(model);
    return model;
  });

  return {
    object,
    update(state, seconds, dt) {
      for (const { item, model } of keys) {
        model.visible = state.keys.includes(item);
        model.position.y = 0.4 + Math.sin(seconds * 2.5) * 0.05;
        model.rotation.y = seconds * 1.5;
      }
      doors.forEach((model, i) => {
        // An open door sinks into the floor, then disappears.
        const bottom = state.doors[i].open ? -DOOR_HEIGHT - 0.05 : 0;
        const move = 2.5 * dt;
        model.position.y += THREE.MathUtils.clamp(bottom - model.position.y, -move, move);
        model.visible = model.position.y > -DOOR_HEIGHT;
      });
    },
  };
}

function createKey(color: Color): THREE.Group {
  const material = new THREE.MeshStandardMaterial({
    color: COLOR_HEX[color],
    emissive: COLOR_HEX[color],
    emissiveIntensity: 0.45, // glows a little, so it is easy to spot in the dark
    roughness: 0.4,
  });
  const key = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.028, 8, 16), material);
  ring.position.y = 0.16;
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.26, 0.045), material);
  stem.position.y = -0.05;
  const upperTooth = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.035, 0.04), material);
  upperTooth.position.set(0.05, -0.08, 0);
  const lowerTooth = upperTooth.clone();
  lowerTooth.position.y = -0.155;
  key.add(ring, stem, upperTooth, lowerTooth);
  return key;
}

/** A wooden block that fills its tile, with a coloured lock on all four sides. */
function createDoor(color: Color): THREE.Group {
  const wood = new THREE.MeshStandardMaterial({ color: "#7a4f2e", roughness: 0.9 });
  const paint = new THREE.MeshStandardMaterial({
    color: COLOR_HEX[color],
    emissive: COLOR_HEX[color],
    emissiveIntensity: 0.3,
    roughness: 0.5,
  });

  const door = new THREE.Group();
  const block = new THREE.Mesh(new THREE.BoxGeometry(0.96, DOOR_HEIGHT, 0.96), wood);
  block.position.y = DOOR_HEIGHT / 2;
  door.add(block);

  // Bands around the block, slightly wider than the wood so they stand out.
  for (const height of [0.14, 0.76]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.99, 0.07, 0.99), paint);
    band.position.y = height;
    door.add(band);
  }
  // Two thin boxes through the middle make a lock plate on every side.
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 1), paint);
  plate.position.y = 0.45;
  const sidePlate = plate.clone();
  sidePlate.rotation.y = Math.PI / 2;
  door.add(plate, sidePlate);

  door.traverse((child) => {
    child.castShadow = true;
    child.receiveShadow = true;
  });
  return door;
}
