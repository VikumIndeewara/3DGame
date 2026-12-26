import * as THREE from "three";
import { parseLevel, type Level } from "./rules/level";

// Step 0: a spinning cube, only to prove the tools work. Step 2 replaces it.

const scene = new THREE.Scene();
scene.background = new THREE.Color("#0b1020");

// Field of view (degrees), width / height, nearest and farthest visible distance.
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 1.5, 4);
camera.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

// A mesh is a shape (geometry) plus a surface (material).
const cube = new THREE.Mesh(
  new THREE.BoxGeometry(1, 1, 1),
  new THREE.MeshStandardMaterial({ color: "#5b7fd6" }),
);
scene.add(cube);

scene.add(new THREE.AmbientLight("#8090c0", 1));
const lamp = new THREE.DirectionalLight("#ffd9a0", 3);
lamp.position.set(2, 4, 3);
scene.add(lamp);

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// The browser calls this before each screen refresh, with the time in milliseconds.
renderer.setAnimationLoop((time) => {
  cube.rotation.y = time / 1000;
  renderer.render(scene, camera);
});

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

const level = await loadLevel("original.json");
if (level) console.log(`${level.name}\n${level.grid.join("\n")}`);
