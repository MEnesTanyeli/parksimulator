import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extraSedans, pilotSedan, sedanPackFile, wheelNodes } from '../src/config.ts';

const input = await readFile(new URL(`../${sedanPackFile}`, import.meta.url));
assert.equal(input.toString('ascii', 0, 4), 'glTF');
assert.equal(input.readUInt32LE(4), 2);
const jsonEnd = 20 + input.readUInt32LE(12);
const source = JSON.parse(input.toString('utf8', 20, jsonEnd));
const data = input.subarray(jsonEnd + 8);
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

function readModel(id) {
  const car = source.nodes.find(node => node.name === id);
  assert.ok(car, `Kaynak düğüm bulunamadı (${id}).`);
  return new Map(car.children.map(index => {
    const { primitives } = source.meshes[source.nodes[index].mesh];
    assert.equal(primitives.length, 1);
    const [primitive] = primitives;
    assert.equal(primitive.mode ?? 4, 4);
    const { POSITION, NORMAL, TEXCOORD_0 } = primitive.attributes;
    return [source.materials[primitive.material].name, {
      positions: readAccessor(POSITION), normals: readAccessor(NORMAL),
      uv: TEXCOORD_0 === undefined ? undefined : readAccessor(TEXCOORD_0),
      indices: readAccessor(primitive.indices).flat(),
    }];
  }));
}

function bounds(points) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const point of points) {
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis], point[axis]);
      max[axis] = Math.max(max[axis], point[axis]);
    }
  }
  return { min, max, center: min.map((value, i) => (value + max[i]) / 2), size: min.map((value, i) => max[i] - value) };
}

function islands({ positions, indices }) {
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
    const prior = welded.get(key);
    if (prior === undefined) welded.set(key, i);
    else merge(prior, i);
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
  return [...groups.values()].map(indices => ({ indices, ...bounds(indices.map(i => positions[i])) }));
}

const sourcePalette = source.materials.find(material => material.name === 'palette');
const atlasFinish = (name, roughnessFactor, metallicFactor) => ({
  name, doubleSided: sourcePalette.doubleSided,
  pbrMetallicRoughness: { ...sourcePalette.pbrMetallicRoughness, roughnessFactor, metallicFactor },
});
const solidFinish = (name, baseColorFactor, roughnessFactor, alphaMode) => ({
  name, doubleSided: true, alphaMode, pbrMetallicRoughness: { baseColorFactor, roughnessFactor, metallicFactor: 0 },
});
const finishes = [
  atlasFinish('trim', 0.78, 0),
  { ...atlasFinish('paint', 0.29, 0.23), extensions: { KHR_materials_clearcoat: { clearcoatFactor: 0.56, clearcoatRoughnessFactor: 0.15 } } },
  atlasFinish('rubber', 0.91, 0), atlasFinish('rim', 0.3, 0.72),
  atlasFinish('satin', 0.48, 0.16), atlasFinish('weathered', 0.84, 0.05),
  solidFinish('windows', [0.19, 0.29, 0.36, 0.68], 0.1, 'BLEND'),
  solidFinish('dark-windows', [0.026, 0.033, 0.054, 0.91], 0.12, 'BLEND'),
  solidFinish('headlamps', [0.83, 0.67, 0.44, 1], 0.18),
  solidFinish('tail-lamps', [0.32, 0.009, 0.005, 1], 0.18),
  solidFinish('interior', [0.035, 0.043, 0.047, 1], 0.84),
  solidFinish('upholstery', [0.12, 0.085, 0.055, 1], 0.76),
];
const material = Object.fromEntries(finishes.map((finish, index) => [finish.name, index]));

function glbWriter(profile, align, extensionsUsed) {
  const model = {
    asset: { ...source.asset, generator: 'Parking Empire / prepare-car-pack' }, extensionsUsed,
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: profile.id, children: [] }],
    meshes: [], materials: finishes, images: [], textures: source.textures, samplers: source.samplers,
    accessors: [], bufferViews: [], buffers: [],
  };
  const chunks = [];
  let offset = 0;
  let triangleCount = 0;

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

  function primitive(part, indices, center, scale, material) {
    const remap = new Map();
    const positions = [], normals = [], uv = [];
    const indexData = Buffer.alloc(indices.length * 2);
    indices.forEach((sourceIndex, i) => {
      if (!remap.has(sourceIndex)) {
        remap.set(sourceIndex, positions.length);
        positions.push(align(part.positions[sourceIndex]).map((value, axis) => Math.fround((value - center[axis]) * scale[axis])));
        const [nx, ny, nz] = part.normals[sourceIndex];
        const vector = [-nx / profile.widthScale / scale[0], nz / scale[1], ny / scale[2]];
        const length = Math.hypot(...vector);
        normals.push(vector.map(value => value / length));
        if (part.uv) uv.push(part.uv[sourceIndex]);
      }
      indexData.writeUInt16LE(remap.get(sourceIndex), i * 2);
    });
    const { min, max } = bounds(positions);
    const attributes = { POSITION: floatAccessor(positions, 'VEC3', { min, max }), NORMAL: floatAccessor(normals, 'VEC3') };
    if (uv.length) attributes.TEXCOORD_0 = floatAccessor(uv, 'VEC2');
    const index = model.accessors.push({ bufferView: bufferView(indexData, 34963), componentType: 5123, count: indices.length, type: 'SCALAR' }) - 1;
    triangleCount += indices.length / 3;
    return { attributes, indices: index, material };
  }

  function mesh(part, name, groups, { center = [0, 0, 0], scale = [1, 1, 1], parent = 0, parentCenter = [0, 0, 0] } = {}) {
    const primitives = [...groups].filter(([, indices]) => indices.length).map(([material, indices]) => primitive(part, indices, center, scale, material));
    assert.ok(primitives.length, name);
    const mesh = model.meshes.push({ name, primitives }) - 1;
    const translation = center.map((value, i) => value - parentCenter[i]);
    const node = model.nodes.push({ name, mesh, translation }) - 1;
    (model.nodes[parent].children ??= []).push(node);
    return node;
  }

  function finish(expectedTriangles) {
    assert.equal(triangleCount, expectedTriangles, `${profile.id} üçgen sayısı değişti.`);
    for (const image of source.images) {
      const view = source.bufferViews[image.bufferView];
      const start = view.byteOffset ?? 0;
      model.images.push({ ...image, bufferView: bufferView(data.subarray(start, start + view.byteLength)) });
    }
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
    return Buffer.concat([header, jsonChunk, binHeader, bin]);
  }
  return { mesh, finish };
}

function splitPalette(part, indices, primary, secondary, select) {
  const groups = new Map([[primary, []], [secondary, []]]);
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = indices.slice(i, i + 3);
    groups.get(triangle.every(index => select(part.uv[index])) ? secondary : primary).push(...triangle);
  }
  return groups;
}

// Kaynak paletin 8 × 8 hücreleri. Her çift sütun ve satır numarasıdır.
const bodyPalette = {
  'Car.001': ['paint', [34]], 'Car.002': ['paint', [31]],
  'Car.003': ['paint', [35]], 'Car.004': ['paint', [72, 74]],
  'Car.005': ['paint', [50, 40]], 'Car.006': ['weathered', [40]],
  'Car.007': ['paint', [77]], 'Car.008': ['paint', [35]],
  'Car.010': ['satin', [54, 53]], 'Car.011': ['satin', [76]],
  'Car.013': ['paint', [76]],
};

function bodyFinishes(id, body, shell) {
  const [finish, cells] = bodyPalette[id];
  const groups = splitPalette(body, shell, material.trim, material[finish],
    ([u, v]) => cells.includes(10 * Math.floor(u * 8) + Math.floor(v * 8)));
  assert.ok(groups.get(material[finish]).length, id);
  const metal = splitPalette(body, groups.get(material.trim), material.trim, material.rim,
    ([u, v]) => Math.floor(u * 8) === 4 && Math.floor(v * 8) === 7);
  groups.set(material.trim, metal.get(material.trim));
  groups.set(material.rim, metal.get(material.rim));
  return groups;
}

function cabinGeometry(profile, min, origin) {
  const part = () => ({ positions: [], normals: [], indices: [] });
  const seats = part(), interior = part();

  function triangle(mesh, a, b, c) {
    const ab = b.map((value, i) => value - a[i]);
    const ac = c.map((value, i) => value - a[i]);
    const normal = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    const length = Math.hypot(...normal);
    if (length < 1e-8) return;
    const targetNormal = normal.map(value => value / length);
    const sourceNormal = [-targetNormal[0] * profile.widthScale, targetNormal[2], targetNormal[1]];
    const sourceLength = Math.hypot(...sourceNormal);
    const index = mesh.positions.length;
    for (const [x, y, z] of [a, b, c]) {
      mesh.positions.push([-x / profile.widthScale, z + origin[1], y + min[2]]);
      mesh.normals.push(sourceNormal.map(value => value / sourceLength));
      mesh.indices.push(index + mesh.indices.length % 3);
    }
  }

  function quad(mesh, a, b, c, d, outward) {
    const ab = b.map((value, i) => value - a[i]);
    const ac = c.map((value, i) => value - a[i]);
    const normal = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    if (normal.reduce((sum, value, i) => sum + value * outward[i], 0) < 0) [b, d] = [d, b];
    triangle(mesh, a, b, c);
    triangle(mesh, a, c, d);
  }

  function box(mesh, x0, x1, y0, y1, z0, z1) {
    quad(mesh, [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [0, 0, -1]);
    quad(mesh, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
    quad(mesh, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
    quad(mesh, [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0]);
    quad(mesh, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
    quad(mesh, [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0]);
  }

  function seatBack(center, z, width) {
    const x0 = center - width / 2, x1 = center + width / 2;
    const bf0 = [x0, 0.79, z + 0.02], bf1 = [x1, 0.79, z + 0.02];
    const br0 = [x0, 0.79, z + 0.24], br1 = [x1, 0.79, z + 0.24];
    const tf0 = [x0, 1.16, z + 0.25], tf1 = [x1, 1.16, z + 0.25];
    const tr0 = [x0, 1.16, z + 0.45], tr1 = [x1, 1.16, z + 0.45];
    quad(seats, bf0, bf1, tf1, tf0, [0, 0, -1]);
    quad(seats, br0, tr0, tr1, br1, [0, 0, 1]);
    quad(seats, bf0, tf0, tr0, br0, [-1, 0, 0]);
    quad(seats, bf1, br1, tr1, tf1, [1, 0, 0]);
    quad(seats, bf0, br0, br1, bf1, [0, -1, 0]);
    quad(seats, tf0, tf1, tr1, tr0, [0, 1, 0]);
  }

  const frontAxle = profile.tracks?.[0][2] ?? (profile.wheels[0].position[2] + profile.wheels[1].position[2]) / 2;
  const rearAxle = profile.tracks?.[2][2] ?? (profile.wheels[2].position[2] + profile.wheels[3].position[2]) / 2;
  const cabinWidth = Math.min(profile.dimensions[0] * 0.68, 1.2);
  const frontSeatZ = frontAxle + 0.93;
  const rearSeatZ = rearAxle - 0.52;
  for (const center of [-cabinWidth * 0.25, cabinWidth * 0.25]) {
    box(seats, center - 0.18, center + 0.18, 0.7, 0.8, frontSeatZ - 0.21, frontSeatZ + 0.16);
    seatBack(center, frontSeatZ, 0.32);
    box(seats, center - 0.14, center + 0.14, 1.15, 1.29, frontSeatZ + 0.36, frontSeatZ + 0.51);
    box(seats, center - 0.21, center + 0.21, 0.7, 0.8, rearSeatZ - 0.26, rearSeatZ + 0.16);
    seatBack(center, rearSeatZ - 0.02, 0.39);
  }

  const dashZ = frontAxle + 0.55;
  const wheelZ = frontAxle + 0.73;
  box(interior, -cabinWidth * 0.5, cabinWidth * 0.5, 0.98, 1.08, dashZ - 0.1, dashZ + 0.16);
  box(interior, -cabinWidth * 0.48, cabinWidth * 0.48, 0.66, 0.69, dashZ + 0.15, rearSeatZ + 0.24);
  const wheelX = -cabinWidth * 0.28, wheelY = 1.105, major = 0.135, tube = 0.016;
  const segments = 14, sides = 6;
  const point = (i, j) => {
    const angle = i / segments * Math.PI * 2;
    const section = j / sides * Math.PI * 2;
    const radial = major + tube * Math.cos(section);
    return [wheelX + radial * Math.cos(angle), wheelY + radial * Math.sin(angle), wheelZ + tube * Math.sin(section)];
  };
  for (let i = 0; i < segments; i++) for (let j = 0; j < sides; j++) {
    const a = point(i, j), b = point(i + 1, j), c = point(i + 1, j + 1), d = point(i, j + 1);
    triangle(interior, a, b, c);
    triangle(interior, a, c, d);
  }
  box(interior, wheelX - 0.035, wheelX + 0.035, wheelY - 0.035, wheelY + 0.035, wheelZ - 0.02, wheelZ + 0.02);
  box(interior, wheelX - 0.014, wheelX + 0.014, wheelY - 0.115, wheelY - 0.02, wheelZ - 0.012, wheelZ + 0.012);
  box(interior, wheelX - 0.105, wheelX - 0.025, wheelY - 0.015, wheelY + 0.01, wheelZ - 0.012, wheelZ + 0.012);
  box(interior, wheelX + 0.025, wheelX + 0.105, wheelY - 0.015, wheelY + 0.01, wheelZ - 0.012, wheelZ + 0.012);
  return { seats, interior };
}

function modelGlb(profile) {
  const parts = readModel(profile.id);
  const body = parts.get('palette');
  const { min, center: origin, size } = bounds(body.positions);
  const align = ([x, y, z]) => [-x * profile.widthScale, z - min[2], y - origin[1]];
  const groups = islands(body);
  const selected = new Set();

  const glb = glbWriter(profile, align, ['KHR_materials_clearcoat']);
  const wheelFinish = indices => splitPalette(body, indices, material.rubber, material.rim,
    ([u, v]) => [4, 6].includes(Math.floor(u * 8)) && Math.floor(v * 8) === 7);

  function locate(at, qualifies, description) {
    const match = groups.filter(group => qualifies(group) && align(group.center).every((value, i) => Math.abs(value - at[i]) < 0.008));
    assert.equal(match.length, 1, `${profile.id} ${description} geometrisi`);
    return match[0];
  }

  for (const [index, name] of wheelNodes.entries()) {
    if (profile.tracks) {
      const belt = locate(profile.tracks[index], group => group.indices.length === 1156 * 3, name);
      selected.add(belt);
      const center = align(belt.center);
      const track = glb.mesh(body, name.replace('wheel-', 'track-'), wheelFinish(belt.indices), { center });
      const rollers = groups.filter(group => group.indices.length === 316 * 3
        && Math.abs(group.center[0] - belt.center[0]) < 0.025 && Math.abs(group.center[1] - belt.center[1]) < 0.27
        && Math.abs(group.center[2] - belt.center[2]) < 0.16).sort((a, b) => a.center[1] - b.center[1]);
      assert.equal(rollers.length, 3, `${profile.id} ${name} palet makaraları`);
      for (const [i, roller] of rollers.entries()) {
        selected.add(roller);
        glb.mesh(body, `roller-${i + 1}`, wheelFinish(roller.indices), { center: align(roller.center), parent: track, parentCenter: center });
      }
      continue;
    }

    const wheel = locate(profile.wheels[index].position, group => group.size[1] > 0.6 && group.size[2] > 0.5, name);
    const center = align(wheel.center);
    const twins = profile.id === 'Car.002' && index >= 2 ? groups.filter(group => group.indices.length === 636 * 3
      && Math.sign(group.center[0]) === Math.sign(wheel.center[0]) && Math.abs(group.center[1] - wheel.center[1]) < 0.01) : [];
    const pieces = [wheel, ...twins];
    for (const piece of pieces) selected.add(piece);
    const indices = pieces.flatMap(piece => piece.indices);
    const points = [...new Set(indices)].map(i => align(body.positions[i]).map((value, axis) => value - center[axis]));
    const extent = bounds(points).size;
    // Normalize the uneven wheel profiles on the damaged example around their authored hubs.
    const fit = profile.id === 'Car.006';
    const y = fit ? center[1] * 2 / extent[1] : 1;
    const z = fit ? center[1] * 2 / extent[2] : 1;
    const sweep = Math.max(...points.map(point => Math.hypot(point[1] * y, point[2] * z)));
    const ground = Math.min(1, (center[1] + 0.002) / sweep);
    const scale = [1, y * ground, z * ground];
    for (const [x, y, z] of points) {
      const radius = Math.hypot(y * scale[1], z * scale[2]);
      const steer = index < 2 ? Math.min(profile.steering, Math.atan2(radius, Math.abs(x))) : 0;
      assert.ok(Math.abs(center[0]) + Math.abs(x) * Math.cos(steer) + radius * Math.sin(steer) <= profile.collider.halfWidth,
        `${profile.id} ${name} collider sınırını aşıyor.`);
    }
    glb.mesh(body, name, wheelFinish(indices), { center, scale });
  }

  const shell = groups.filter(group => !selected.has(group)).flatMap(group => group.indices);
  glb.mesh(body, 'body', bodyFinishes(profile.id, body, shell));
  const partNames = { glass: 'windows', glassBlack: 'dark-windows', stopLight: 'tail-lamps' };
  for (const [sourceName, name] of Object.entries(partNames)) {
    const part = parts.get(sourceName);
    if (part) glb.mesh(part, name, [[material[name], part.indices]]);
  }
  const lights = parts.get('headLight');
  assert.equal(!!lights, !!profile.headlightMount, profile.id);
  if (lights) {
    const clusters = islands(lights);
    const front = clusters.filter(group => group.center[1] < min[1] + size[1] * 0.17);
    const other = clusters.filter(group => !front.includes(group)).flatMap(group => group.indices);
    glb.mesh(lights, 'headlamps', [[material.headlamps, front.flatMap(group => group.indices)]]);
    if (other.length) glb.mesh(lights, 'extra-lenses', [[material.headlamps, other]]);
  }
  let triangles = [...parts.values()].reduce((count, part) => count + part.indices.length / 3, 0);
  if (profile.id === 'Car.007') {
    const detail = readModel('Car.009').get('palette');
    glb.mesh(detail, 'cabin-detail', [[material.trim, detail.indices]]);
    triangles += detail.indices.length / 3;
  }
  const cabin = cabinGeometry(profile, min, origin);
  glb.mesh(cabin.seats, 'cabin-seats', [[material.upholstery, cabin.seats.indices]]);
  glb.mesh(cabin.interior, 'cabin-controls', [[material.interior, cabin.interior.indices]]);
  triangles += (cabin.seats.indices.length + cabin.interior.indices.length) / 3;
  return { triangles, bytes: glb.finish(triangles) };
}

export async function prepareCarPack(profiles = [pilotSedan, ...extraSedans]) {
  const output = profiles.map(profile => ({ profile, ...modelGlb(profile) }));
  for (const { profile, triangles, bytes } of output) {
    const path = new URL(`../${profile.file}`, import.meta.url);
    await mkdir(new URL('.', path), { recursive: true });
    await writeFile(path, bytes);
    const module = new URL(`../src/assets/vehicle-pack/${profile.id}.js`, import.meta.url);
    await mkdir(new URL('.', module), { recursive: true });
    await writeFile(module, `export default '${gzipSync(bytes).toString('base64')}';\n`);
    console.log(`${profile.id} hazır. ${triangles} üçgen ve ${bytes.length} bayt.`);
  }
}

if (fileURLToPath(import.meta.url) === process.argv[1]) await prepareCarPack();
