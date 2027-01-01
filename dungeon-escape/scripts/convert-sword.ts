import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { SimplifyModifier } from "three/addons/modifiers/SimplifyModifier.js";
import { mergeVertices, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";

// Turns the downloaded sword (.obj) into a small .glb: fewer triangles, real colours, one unit
// long, with the blade pointing up and the hand at [0, 0, 0].
//
//   npm run sword -- "../72-sword_black_death_obj/swordHIgh.obj" public/models/sword.glb

const KEEP = 0.25; // share of the points that stay; the sword is small on the screen
const LENGTH = 26.02; // these three were measured in the file
const HAND = new THREE.Vector3(0.19, 7.6, -13.5);

const COLORS: Record<string, THREE.MeshStandardMaterial> = {
  BLADE: new THREE.MeshStandardMaterial({ color: "#8d97ad", metalness: 0.3, roughness: 0.35 }),
  handle: new THREE.MeshStandardMaterial({ color: "#4a2f22", roughness: 0.7 }),
  gemstone: new THREE.MeshStandardMaterial({ color: "#ff3020", emissive: "#ff2010", emissiveIntensity: 3 }),
};

const [source, result] = process.argv.slice(2);
if (!source || !result) {
  console.error("Use it like this: npm run sword -- <sword.obj> <sword.glb>");
  process.exit(1);
}

// The exporter was written for browsers. Node has no FileReader, but this much is enough.
Object.assign(globalThis, {
  FileReader: class {
    result: ArrayBuffer | null = null;
    onloadend: (() => void) | null = null;
    readAsArrayBuffer(blob: Blob): void {
      void blob.arrayBuffer().then((buffer) => {
        this.result = buffer;
        this.onloadend?.();
      });
    }
  },
});

const sword = new THREE.Group();
for (const child of new OBJLoader().parse(readFileSync(source, "utf8")).children) {
  if (!(child instanceof THREE.Mesh)) continue;
  const names = [child.material].flat().map(({ name }: THREE.Material) => name);
  for (const { start, count, materialIndex = 0 } of child.geometry.groups) {
    const points = child.geometry.attributes.position.array.slice(start * 3, (start + count) * 3);
    const part = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(points, 3));
    part.translate(-HAND.x, -HAND.y, -HAND.z).rotateZ(Math.PI).scale(1 / LENGTH, 1 / LENGTH, 1 / LENGTH);

    const whole = mergeVertices(part, 1e-5);
    const before = whole.attributes.position.count;
    const small = await new SimplifyModifier().modify(whole, Math.floor(before * (1 - KEEP)));
    const mesh = new THREE.Mesh(mergeVertices(toCreasedNormals(small, 0.6)), COLORS[names[materialIndex]]);
    mesh.name = names[materialIndex];
    sword.add(mesh);
    console.log(`${mesh.name}: ${count / 3} -> ${(mesh.geometry.index?.count ?? 0) / 3} triangles`);
  }
}

const file = (await new GLTFExporter().parseAsync(sword, { binary: true })) as ArrayBuffer;
mkdirSync(dirname(result), { recursive: true });
writeFileSync(result, Buffer.from(file));
console.log(`${(file.byteLength / 1e6).toFixed(2)} MB  ${result}`);
