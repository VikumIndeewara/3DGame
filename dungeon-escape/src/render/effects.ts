import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

// Draws the scene in three passes: first the normal picture, then a soft glow around
// everything very bright, then the colours are made ready for the screen.

const GLOW = { strength: 0.35, radius: 0.5, threshold: 1 }; // only what is brighter than white glows
const BRIGHTNESS = 1.1;

export interface Effects {
  setSize(width: number, height: number): void;
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  /** Frees the graphics memory. */
  dispose(): void;
}

export function createEffects(renderer: THREE.WebGLRenderer): Effects {
  // Lamps are brighter than a screen can show. This squeezes them into what it can, and
  // leaves normal colours as they are, so a red key still looks like its red door.
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = BRIGHTNESS;

  // Half floats can hold colours brighter than white. Four samples per pixel smooth the edges.
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.setPixelRatio(renderer.getPixelRatio());

  const picture = new RenderPass(new THREE.Scene(), new THREE.Camera()); // render() fills in the real ones
  const glow = new UnrealBloomPass(new THREE.Vector2(1, 1), GLOW.strength, GLOW.radius, GLOW.threshold);
  const output = new OutputPass();
  for (const pass of [picture, glow, output]) composer.addPass(pass);

  return {
    setSize(width, height) {
      renderer.setSize(width, height);
      composer.setSize(width, height);
    },
    render(scene, camera) {
      picture.scene = scene;
      picture.camera = camera;
      composer.render();
    },
    dispose() {
      for (const pass of [picture, glow, output]) pass.dispose();
      composer.dispose();
    },
  };
}

/** A colour brighter than white, so that it glows. */
export function glowing(color: string, brightness: number): THREE.Color {
  return new THREE.Color(color).multiplyScalar(brightness);
}
