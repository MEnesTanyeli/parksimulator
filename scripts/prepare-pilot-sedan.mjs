import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { pilotSedan, wheelNodes } from '../src/config.ts';

const input = await readFile(new URL(`../${pilotSedan.sourceFile}`, import.meta.url));
assert.equal(input.toString('ascii', 0, 4), 'glTF');
assert.equal(input.readUInt32LE(4), 2);
const jsonEnd = 20 + input.readUInt32LE(12);
const source = JSON.parse(input.toString('utf8', 20, jsonEnd));
const data = input.subarray(jsonEnd + 8);
const car = source.nodes.find(node => node.name === pilotSedan.id);
assert.ok(car, `Kaynak düğüm bulunamadı (${pilotSedan.id}).`);
const sourceParts = new Map(car.children.map(index => {
  const { primitives } = source.meshes[source.nodes[index].mesh];
  assert.equal(primitives.length, 1);
  const [primitive] = primitives;
  return [source.materials[primitive.material].name, primitive];
}));

const ranges = { SCALAR: 1, VEC2: 2, VEC3: 3 };
const readers = { 5123: [2, 'readUInt16LE'], 5125: [4, 'readUInt32LE'], 5126: [4, 'readFloatLE'] };

function readAccessor(index) {
  const { type, componentType, bufferView, byteOffset = 0, count } = source.accessors[index];
  const view = source.bufferViews[bufferView];
  const [width, read] = readers[componentType];
  const fields = ranges[type];
  const stride = view.byteStride ?? width * fields;
  const start = (view.byteOffset ?? 0) + byteOffset;
  return Array.from({ length: count }, (_, i) => Array.from({ length: fields }, (_, j) => data[read](start + i * stride + j * width)));
}

function readPrimitive(primitive) {
  assert.equal(primitive.mode ?? 4, 4);
  const { POSITION, NORMAL, TEXCOORD_0 } = primitive.attributes;
  return {
    positions: readAccessor(POSITION), normals: readAccessor(NORMAL),
    uv: TEXCOORD_0 === undefined ? undefined : readAccessor(TEXCOORD_0),
    indices: readAccessor(primitive.indices).flat(),
  };
}

function bounds(points) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const point of points) {
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis], point[axis]);
      max[axis] = Math.max(max[axis], point[axis]);
    }
  }
  return { min, max, center: min.map((value, i) => (value + max[i]) / 2) };
}

function connectedTriangles({ positions, indices }) {
  const parents = positions.map((_, i) => i);
  const welded = new Map();
  function find(index) {
    while (parents[index] !== index) {
      parents[index] = parents[parents[index]];
      index = parents[index];
    }
    return index;
  }
  const merge = (a, b) => { parents[find(b)] = find(a); };

  positions.forEach((point, i) => {
    const key = point.map(value => Math.round(value * 100_000)).join(',');
    const existing = welded.get(key);
    if (existing === undefined) welded.set(key, i);
    else merge(existing, i);
  });
  for (let i = 0; i < indices.length; i += 3) {
    merge(indices[i], indices[i + 1]);
    merge(indices[i], indices[i + 2]);
  }
  const groups = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const root = find(indices[i]);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(indices[i], indices[i + 1], indices[i + 2]);
  }
  return [...groups.values()];
}

const body = readPrimitive(sourceParts.get('palette'));
const { min, center } = bounds(body.positions);
const align = ([x, y, z]) => [-x * pilotSedan.widthScale, z - min[2], y - center[1]];
const width = pilotSedan.collider.halfWidth;

const bodyTriangles = [];
const wheels = new Map();
for (const indices of connectedTriangles(body)) {
  const points = indices.map(i => body.positions[i]);
  const part = bounds(points);
  // The four circular meshes are disconnected from the chassis, including at UV and normal seams.
  const radius = (part.max[2] - part.min[2]) / 2;
  const wheel = Math.abs(part.center[0]) > 0.5 && radius > 0.3 && radius < 0.35
    && Math.abs((part.max[1] - part.min[1]) / 2 - radius) < 0.002;
  if (!wheel) {
    bodyTriangles.push(...indices);
    continue;
  }
  const position = align(part.center);
  const front = position[2] < 0;
  const side = position[0] < 0 ? 'left' : 'right';
  const name = `wheel-${front ? 'front' : 'back'}-${side}`;
  assert.ok(!wheels.has(name), `Tekerlek birden çok kez bulundu (${name}).`);
  const expected = pilotSedan.wheels[wheelNodes.indexOf(name)];
  assert.ok(expected && expected.position.every((value, i) => Math.abs(value - position[i]) < 0.001));
  assert.ok(Math.abs(expected.radius - radius) < 0.001);
  for (const point of points) {
    const [x, y, z] = align(point).map((value, i) => value - position[i]);
    const rollRadius = Math.hypot(y, z);
    const steer = front ? Math.min(pilotSedan.steering, Math.atan2(rollRadius, Math.abs(x))) : 0;
    assert.ok(Math.abs(position[0]) + Math.abs(x) * Math.cos(steer) + rollRadius * Math.sin(steer) <= width);
    assert.ok(position[1] - rollRadius >= -0.003, 'Tekerlek yuvarlanırken zemin sınırını aşıyor.');
  }
  wheels.set(name, { indices, position });
}
assert.equal(wheels.size, wheelNodes.length);

const finishes = [
  { name: 'trim', matte: 0.78, metal: 0 }, { name: 'paint', matte: 0.38, metal: 0.31 },
  { name: 'rubber', matte: 0.91, metal: 0 }, { name: 'rim', matte: 0.39, metal: 0.6 },
];
const palette = source.materials[sourceParts.get('palette').material];
const materials = finishes.map(({ name, matte, metal }) => ({
  name, doubleSided: palette.doubleSided,
  pbrMetallicRoughness: { ...palette.pbrMetallicRoughness, roughnessFactor: matte, metallicFactor: metal },
  ...(name === 'paint' ? { extensions: { KHR_materials_clearcoat: { clearcoatFactor: 0.19, clearcoatRoughnessFactor: 0.27 } } } : {}),
}));
const extraParts = [
  { sourceName: 'glass', name: 'windows', color: [0.54, 0.63, 0.70, 0.79], roughness: 0.24 },
  { sourceName: 'headLight', name: 'headlamps', color: [0.83, 0.67, 0.44, 1], roughness: 0.36 },
  { sourceName: 'stopLight', name: 'tail-lamps', color: [0.32, 0.009, 0.005, 1], roughness: 0.36 },
];
for (const part of extraParts) {
  const original = source.materials[sourceParts.get(part.sourceName).material];
  materials.push({
    name: part.name, doubleSided: original.doubleSided, alphaMode: original.alphaMode,
    pbrMetallicRoughness: { baseColorFactor: part.color, metallicFactor: 0, roughnessFactor: part.roughness },
  });
}

const model = {
  asset: { ...source.asset, generator: 'Parking Empire / prepare-pilot-sedan' },
  extensionsUsed: ['KHR_materials_clearcoat'],
  scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: pilotSedan.id, children: [] }],
  meshes: [], materials, images: [], textures: source.textures, samplers: source.samplers,
  accessors: [], bufferViews: [], buffers: [],
};
const chunks = [];
let offset = 0;

function bufferView(bytes, target) {
  const padding = (4 - offset % 4) % 4;
  chunks.push(Buffer.alloc(padding), bytes);
  const view = model.bufferViews.push({ buffer: 0, byteOffset: offset + padding, byteLength: bytes.length, target }) - 1;
  offset += padding + bytes.length;
  return view;
}

function floatAccessor(points, type, limits = {}) {
  const coords = points.flat();
  const buffer = Buffer.alloc(coords.length * 4);
  coords.forEach((value, i) => buffer.writeFloatLE(value, i * 4));
  return model.accessors.push({ bufferView: bufferView(buffer, 34962), componentType: 5126, count: points.length, type, ...limits }) - 1;
}

function writePrimitive(part, indices, position, material) {
  const remap = new Map();
  const positions = [], normals = [], uv = [];
  const indexData = Buffer.alloc(indices.length * 2);
  indices.forEach((sourceIndex, i) => {
    if (!remap.has(sourceIndex)) {
      remap.set(sourceIndex, positions.length);
      positions.push(align(part.positions[sourceIndex]).map((value, axis) => Math.fround(value - position[axis])));
      const [nx, ny, nz] = part.normals[sourceIndex];
      const x = -nx / pilotSedan.widthScale;
      const length = Math.hypot(x, nz, ny);
      normals.push([x / length, nz / length, ny / length]);
      if (part.uv) uv.push(part.uv[sourceIndex]);
    }
    indexData.writeUInt16LE(remap.get(sourceIndex), i * 2);
  });
  const { min, max } = bounds(positions);
  const attributes = { POSITION: floatAccessor(positions, 'VEC3', { min, max }), NORMAL: floatAccessor(normals, 'VEC3') };
  if (uv.length) attributes.TEXCOORD_0 = floatAccessor(uv, 'VEC2');
  const index = model.accessors.push({ bufferView: bufferView(indexData, 34963), componentType: 5123, count: indices.length, type: 'SCALAR' }) - 1;
  return { attributes, indices: index, material };
}

function splitByPalette(indices, primary, secondary, isSecondary) {
  const groups = new Map([[primary, []], [secondary, []]]);
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = indices.slice(i, i + 3);
    const key = triangle.every(index => isSecondary(body.uv[index])) ? secondary : primary;
    groups.get(key).push(...triangle);
  }
  return groups;
}

function addMesh(part, name, groups, translation = [0, 0, 0]) {
  const primitives = [...groups].filter(([, indices]) => indices.length).map(([material, indices]) => writePrimitive(part, indices, translation, material));
  const mesh = model.meshes.push({ name, primitives }) - 1;
  model.nodes[0].children.push(model.nodes.push({ name, mesh, translation }) - 1);
}

addMesh(body, 'body', splitByPalette(bodyTriangles, 0, 1, ([u, v]) => Math.floor(u * 8) === 3 && Math.floor(v * 8) === 4));
for (const [name, { indices, position }] of wheels) {
  addMesh(body, name, splitByPalette(indices, 2, 3, ([u, v]) => [4, 6].includes(Math.floor(u * 8)) && Math.floor(v * 8) === 7), position);
}
for (const [index, part] of extraParts.entries()) {
  const mesh = readPrimitive(sourceParts.get(part.sourceName));
  addMesh(mesh, part.name, [[finishes.length + index, mesh.indices]]);
}
for (const image of source.images) {
  const view = source.bufferViews[image.bufferView];
  const start = view.byteOffset ?? 0;
  model.images.push({ ...image, bufferView: bufferView(data.subarray(start, start + view.byteLength)) });
}

const outputTriangles = model.meshes.flatMap(mesh => mesh.primitives).reduce((n, primitive) => n + model.accessors[primitive.indices].count / 3, 0);
assert.equal(outputTriangles, 6590);
const bin = Buffer.concat([...chunks, Buffer.alloc((4 - offset % 4) % 4)]);
model.buffers.push({ byteLength: bin.length });
const json = Buffer.from(JSON.stringify(model));
const jsonChunk = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 32)]);
const header = Buffer.alloc(20);
header.write('glTF');
header.writeUInt32LE(2, 4);
header.writeUInt32LE(header.length + jsonChunk.length + 8 + bin.length, 8);
header.writeUInt32LE(jsonChunk.length, 12);
header.write('JSON', 16);
const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(bin.length, 0);
binHeader.write('BIN\0', 4);
const output = Buffer.concat([header, jsonChunk, binHeader, bin]);
await writeFile(new URL(`../${pilotSedan.file}`, import.meta.url), output);
console.log(`${pilotSedan.id} hazır. ${outputTriangles} üçgen ve ${output.length} bayt.`);
