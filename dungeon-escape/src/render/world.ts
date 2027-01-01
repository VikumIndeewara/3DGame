import * as THREE from "three";
import type { Level, Position } from "../rules/level";
import { glowing } from "./effects";

// Draws the parts of a level that never move: walls, floor, water and torches.
// Tile [column, row] has its centre at x = column, z = row. The floor is at y = 0.

export const WALL_HEIGHT = 1;
const TORCH_SPACING = 4;
const MAX_TORCHES = 8; // every light slows down drawing, so keep the number small

export interface World {
  object: THREE.Group;
  /** Moves the water and flickers the torches. Decoration only, not game logic. */
  animate(seconds: number): void;
}

export function createWorld(level: Level): World {
  const object = new THREE.Group();

  // Sort the tiles by type, so each type can be drawn as one instanced mesh.
  const walls: Position[] = [];
  const floors: Position[] = [];
  const waters: Position[] = [];
  level.grid.forEach((line, row) => {
    [...line].forEach((tile, column) => {
      const list = tile === "#" ? walls : tile === "~" ? waters : floors;
      list.push([column, row]);
    });
  });

  const wallMaterial = new THREE.MeshStandardMaterial({ color: "#5a6fa8", roughness: 0.9 });
  const floorMaterial = new THREE.MeshStandardMaterial({ color: "#80604a", roughness: 1 });
  const waterMaterial = new THREE.MeshStandardMaterial({
    color: "#1c7fb0",
    emissive: "#0a5f95",
    emissiveIntensity: 0.6,
    roughness: 0.25,
  });

  const water = createTiles(waters, 0.2, -0.1, waterMaterial);
  object.add(
    createTiles(walls, WALL_HEIGHT, WALL_HEIGHT, wallMaterial),
    createTiles(floors, 0.2, 0, floorMaterial),
    water,
  );

  // A glowing plate marks the exit.
  const exitPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.86, 0.04, 0.86),
    new THREE.MeshStandardMaterial({ color: "#5dffa0", emissive: "#2fd67a", emissiveIntensity: 2 }),
  );
  exitPlate.position.set(level.exit[0], 0.02, level.exit[1]);
  object.add(exitPlate);

  // Soft light everywhere, plus moonlight that casts shadows.
  object.add(new THREE.HemisphereLight("#8fa4e0", "#3a2a30", 0.6));
  object.add(...createMoon(level));

  const torches = chooseTorchTiles(level).map(createTorch);
  for (const torch of torches) object.add(torch.object);

  return {
    object,
    animate(seconds) {
      water.position.y = Math.sin(seconds * 1.5) * 0.02;
      torches.forEach((torch, i) => {
        // Two waves at different speeds look like an uneven flame.
        const flicker = Math.sin(seconds * 9 + i * 2) * 0.1 + Math.sin(seconds * 23 + i) * 0.05;
        torch.light.intensity = 7 * (1 + flicker);
        torch.flame.scale.y = 1 + flicker;
      });
    },
  };
}

/** One box per tile, all drawn together. `top` is the height of the upper surface. */
function createTiles(tiles: Position[], height: number, top: number, material: THREE.Material): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, height, 1), material, tiles.length);
  const place = new THREE.Matrix4();
  const shade = new THREE.Color();
  tiles.forEach(([column, row], i) => {
    // Each copy is placed by a matrix, which stores a position, rotation and size.
    mesh.setMatrixAt(i, place.makeTranslation(column, top - height / 2, row));
    // Slightly different brightness per tile, always the same for the same tile.
    mesh.setColorAt(i, shade.setScalar(0.85 + ((column * 7 + row * 13) % 5) * 0.05));
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createMoon(level: Level): THREE.Object3D[] {
  const width = level.grid[0].length;
  const depth = level.grid.length;
  const moon = new THREE.DirectionalLight("#9fb4ff", 0.8);
  moon.target.position.set((width - 1) / 2, 0, (depth - 1) / 2);
  moon.position.copy(moon.target.position).add(new THREE.Vector3(-6, 14, 5));

  // Shadows are only worked out inside this box, so it must cover the whole map.
  const reach = Math.hypot(width, depth) / 2 + 1;
  moon.shadow.camera.left = moon.shadow.camera.bottom = -reach;
  moon.shadow.camera.right = moon.shadow.camera.top = reach;
  moon.shadow.camera.far = 16 + reach * 2;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.normalBias = 0.03; // avoids striped shadows on flat surfaces
  moon.castShadow = true;
  return [moon, moon.target];
}

/** Picks walls with open ground in front of them (the next row), spaced apart. */
function chooseTorchTiles(level: Level): Position[] {
  const chosen: Position[] = [];
  for (let row = 0; row < level.grid.length - 1; row++) {
    for (let column = 0; column < level.grid[row].length; column++) {
      const hasSpace = level.grid[row][column] === "#" && level.grid[row + 1][column] !== "#";
      const atDoor = level.doors.some(({ at }) => at[0] === column && at[1] === row + 1);
      const farEnough = chosen.every(([c, r]) => Math.hypot(c - column, r - row) >= TORCH_SPACING);
      if (hasSpace && !atDoor && farEnough) chosen.push([column, row]);
      if (chosen.length === MAX_TORCHES) return chosen;
    }
  }
  return chosen;
}

function createTorch([column, row]: Position) {
  const object = new THREE.Group();
  object.position.set(column, 0.65, row + 0.58); // just in front of the wall

  const stick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.03, 0.3, 6),
    new THREE.MeshStandardMaterial({ color: "#4a3020" }),
  );
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.08, 0.22, 6),
    new THREE.MeshBasicMaterial({ color: glowing("#ffa030", 4) }),
  );
  flame.position.y = 0.25;

  const light = new THREE.PointLight("#ff8a3a", 7, 7);
  light.position.set(0, 0.35, 0.2);

  object.add(stick, flame, light);
  return { object, flame, light };
}
