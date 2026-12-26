import * as THREE from "three";
import { createWorld } from "./render/world";
import { parseLevel, type Level } from "./rules/level";

/** Fetches a level file and checks it. Returns null if anything is wrong. */
async function loadLevel(file: string): Promise<Level | null> {
  const response = await fetch(`/levels/${file}`);
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    console.error(`Could not read ${file}. The file is missing or is not valid JSON.`);
    return null;
  }

  const result = parseLevel(data);
  if (!result.ok) {
    console.error(`${file} has problems:\n- ${result.errors.join("\n- ")}`);
    return null;
  }
  return result.level;
}

function startGame(level: Level): void {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#0b1020");

  const world = createWorld(level);
  scene.add(world.object);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  document.body.appendChild(renderer.domElement);

  // A fixed view of the whole map from above. Step 4 replaces it with a follow camera.
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
  function fitToWindow(): void {
    const width = level.grid[0].length;
    const depth = level.grid.length;
    camera.aspect = window.innerWidth / window.innerHeight;
    const distance = Math.max(depth, width / camera.aspect) * 1.3;
    const center = new THREE.Vector3((width - 1) / 2, 0, (depth - 1) / 2);
    camera.position.set(center.x, distance * 0.9, center.z + distance * 0.45);
    camera.lookAt(center);
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
  fitToWindow();
  window.addEventListener("resize", fitToWindow);

  renderer.setAnimationLoop((time) => {
    world.animate(time / 1000);
    renderer.render(scene, camera);
  });
}

const level = await loadLevel("original.json");
if (level) {
  console.log(`${level.name}\n${level.grid.join("\n")}`);
  startGame(level);
}
