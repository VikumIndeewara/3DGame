import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import sharp from "sharp";

// Makes a 3D model (.glb) small enough for a website: smaller pictures, and only the parts
// and data that the game uses.
//
//   npm run shrink -- <model.glb> <result.glb> [parts to leave out]
//   npm run shrink -- "../Bestiary/Imp.glb" public/models/imp.glb Imp_Mace

const PICTURE_SIZE = 512; // pixels; the monster is small on the screen
const QUALITY = 85;
const KEEP = ["POSITION", "NORMAL", "TEXCOORD_0", "JOINTS_0", "WEIGHTS_0"];

// A .glb file is a description in JSON, followed by one long block of numbers and pictures.
// These are the parts of the description that change here.
interface Primitive {
  attributes: Record<string, number>;
  indices: number;
}
interface Model {
  nodes: { name?: string; mesh?: number; skin?: number; children?: number[] }[];
  meshes: { primitives: Primitive[] }[];
  skins: { inverseBindMatrices: number }[];
  accessors: { bufferView: number }[];
  bufferViews: { buffer: number; byteOffset?: number; byteLength: number }[];
  buffers: { byteLength: number; uri?: string }[];
  images: { bufferView: number; mimeType: string; uri?: string }[];
  textures: { source?: number; extensions?: object }[];
  extensionsUsed?: string[];
  extensionsRequired?: string[];
}

const [source, result, ...leaveOut] = process.argv.slice(2);
if (!source || !result) {
  console.error("Use it like this: npm run shrink -- <model.glb> <result.glb> [parts to leave out]");
  process.exit(1);
}

// A .glb file holds everything. A .gltf file is only the description, and it names the other files.
function readModel(): { model: Model; data: Buffer } {
  const file = readFileSync(source);
  if (source.endsWith(".gltf")) {
    const model = JSON.parse(file.toString()) as Model;
    return { model, data: readFileSync(join(dirname(source), model.buffers[0].uri!)) };
  }
  const jsonLength = file.readUInt32LE(12);
  const model = JSON.parse(file.subarray(20, 20 + jsonLength).toString()) as Model;
  return { model, data: file.subarray(20 + jsonLength + 8) };
}
const { model, data } = readModel();

for (const name of leaveOut) {
  const index = model.nodes.findIndex((node) => node.name === name);
  if (index === -1) throw new Error(`There is no part called "${name}" in this model.`);
  delete model.nodes[index].mesh; // an empty node stays, so the numbers of the others don't change
  delete model.nodes[index].skin;
}

// Copy only what is still used into a new block.
const usedMeshes = new Set(model.nodes.flatMap(({ mesh }) => (mesh === undefined ? [] : [mesh])));
const views: Model["bufferViews"] = [];
const blocks: Buffer[] = [];
let size = 0;
function addBlock(block: Buffer, view: object): number {
  const padding = Buffer.alloc((4 - (block.length % 4)) % 4); // every block starts at a multiple of 4
  views.push({ ...view, buffer: 0, byteOffset: size, byteLength: block.length });
  blocks.push(block, padding);
  size += block.length + padding.length;
  return views.length - 1;
}
function read(view: number): Buffer {
  const { byteOffset = 0, byteLength } = model.bufferViews[view];
  return data.subarray(byteOffset, byteOffset + byteLength);
}

const accessors: Model["accessors"] = [];
const moved = new Map<number, number>();
function keepNumbers(index: number): number {
  const known = moved.get(index);
  if (known !== undefined) return known;
  const accessor = model.accessors[index];
  const view = addBlock(read(accessor.bufferView), model.bufferViews[accessor.bufferView]);
  accessors.push({ ...accessor, bufferView: view });
  moved.set(index, accessors.length - 1);
  return accessors.length - 1;
}

const meshNumbers = new Map([...usedMeshes].map((mesh, i) => [mesh, i]));
model.meshes = [...usedMeshes].map((mesh) => ({
  ...model.meshes[mesh],
  weights: undefined, // other shapes, such as a smile, aren't used
  extras: undefined,
  primitives: model.meshes[mesh].primitives.map((primitive) => ({
    ...primitive,
    targets: undefined,
    attributes: Object.fromEntries(
      KEEP.filter((name) => name in primitive.attributes).map((name) => [name, keepNumbers(primitive.attributes[name])]),
    ),
    indices: keepNumbers(primitive.indices),
  })),
}));
for (const node of model.nodes) if (node.mesh !== undefined) node.mesh = meshNumbers.get(node.mesh);
for (const skin of model.skins) skin.inverseBindMatrices = keepNumbers(skin.inverseBindMatrices);

for (const image of model.images) {
  const original = image.uri ? readFileSync(join(dirname(source), image.uri)) : read(image.bufferView);
  delete image.uri;
  const picture = await sharp(original)
    .resize(PICTURE_SIZE, PICTURE_SIZE, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: QUALITY })
    .toBuffer();
  image.bufferView = addBlock(picture, {});
  image.mimeType = "image/webp";
}
for (const texture of model.textures) {
  texture.extensions = { EXT_texture_webp: { source: texture.source } };
  delete texture.source;
}
model.extensionsUsed = [...(model.extensionsUsed ?? []), "EXT_texture_webp"];
model.extensionsRequired = [...(model.extensionsRequired ?? []), "EXT_texture_webp"];
model.accessors = accessors;
model.bufferViews = views;
model.buffers = [{ byteLength: size }];

const json = Buffer.from(JSON.stringify(model));
const jsonBlock = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, " ")]);
const header = Buffer.alloc(20);
header.write("glTF", 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(20 + jsonBlock.length + 8 + size, 8);
header.writeUInt32LE(jsonBlock.length, 12);
header.write("JSON", 16);
const dataHeader = Buffer.alloc(8);
dataHeader.writeUInt32LE(size, 0);
dataHeader.write("BIN\0", 4);

mkdirSync(dirname(result), { recursive: true });
writeFileSync(result, Buffer.concat([header, jsonBlock, dataHeader, ...blocks]));
const megabytes = (path: string): string => `${(statSync(path).size / 1e6).toFixed(2)} MB`;
console.log(`${megabytes(source)} -> ${megabytes(result)}  ${result}`);
