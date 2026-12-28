import * as THREE from "three";

/** Returns null if the browser can't show 3D graphics, for example when they are turned off. */
export function createRenderer(): THREE.WebGLRenderer | null {
  try {
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    return renderer;
  } catch {
    return null; // Three.js has already written the reason to the console
  }
}

/** Stops drawing, takes the canvas off the page and frees the graphics memory. */
export function removeRenderer(renderer: THREE.WebGLRenderer): void {
  renderer.setAnimationLoop(null);
  renderer.domElement.remove();
  renderer.dispose();
  renderer.forceContextLoss(); // browsers allow only a few 3D canvases at a time
}
