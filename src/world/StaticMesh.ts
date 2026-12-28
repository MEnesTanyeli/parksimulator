import { Entity, Mesh, MeshInstance, PRIMITIVE_TRIANGLES, type GraphicsDevice, type StandardMaterial } from 'playcanvas';

const faces = [
  [[1, 0, 0], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]]],
  [[-1, 0, 0], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]]],
  [[0, 1, 0], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]],
  [[0, -1, 0], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]],
  [[0, 0, 1], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]],
  [[0, 0, -1], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]],
] as const;

interface Group {
  material: StandardMaterial;
  casts: boolean;
  receives: boolean;
  positions: number[];
  normals: number[];
  uv: number[];
  indices: number[];
}

type Triple = readonly [number, number, number];

// One mesh per material and shadow mode for each sector of authored street geometry.
export class StaticMesh {
  private readonly groups = new Map<string, Group>();

  constructor(private readonly device: GraphicsDevice, private readonly parent: Entity) {}

  box(material: StandardMaterial, x: number, y: number, z: number,
    width: number, height: number, depth: number, yaw = 0, casts = true, repeat = 1): void {
    const group = this.group(material, casts);
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    for (const [normal, corners] of faces) {
      this.indices(group, repeat, repeat);
      for (const [cx, cy, cz] of corners) {
        const dx = cx * width / 2;
        const dz = cz * depth / 2;
        group.positions.push(x + dx * cos + dz * sin, y + cy * height / 2, z - dx * sin + dz * cos);
        group.normals.push(normal[0] * cos + normal[2] * sin, normal[1], -normal[0] * sin + normal[2] * cos);
      }
    }
  }

  floor(material: StandardMaterial, x: number, y: number, z: number, width: number, depth: number,
    repeatX = 1, repeatZ = 1, yaw = 0): void {
    const w = width / 2;
    const d = depth / 2;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const corners = [[-w, d], [w, d], [w, -d], [-w, -d]];
    const group = this.group(material, false);
    this.indices(group, repeatX, repeatZ);
    for (const [dx, dz] of corners) {
      group.positions.push(x + dx * cos + dz * sin, y, z - dx * sin + dz * cos);
      group.normals.push(0, 1, 0);
    }
  }

  sign(material: StandardMaterial, x: number, y: number, z: number, width: number, height: number, yaw = 0): void {
    const w = width / 2;
    const h = height / 2;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const corners = [[-w, -h], [w, -h], [w, h], [-w, h]];
    const group = this.group(material, false, false);
    this.indices(group, 1, 1);
    for (const [dx, dy] of corners) {
      group.positions.push(x + dx * cos, y + dy, z - dx * sin);
      group.normals.push(sin, 0, cos);
    }
  }

  triangle(material: StandardMaterial, a: Triple, b: Triple, c: Triple): void {
    const group = this.group(material, false);
    const index = group.positions.length / 3;
    group.positions.push(...a, ...b, ...c);
    group.indices.push(index, index + 1, index + 2);
    group.normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    group.uv.push(0, 0, 1, 0, 0.5, 1);
  }

  finish(): void {
    const casting: MeshInstance[] = [];
    const flat: MeshInstance[] = [];
    const panels: MeshInstance[] = [];
    for (const group of this.groups.values()) {
      const mesh = new Mesh(this.device);
      mesh.setPositions(group.positions);
      mesh.setNormals(group.normals);
      mesh.setUvs(0, group.uv);
      mesh.setIndices(group.indices);
      mesh.update(PRIMITIVE_TRIANGLES);
      const instances = group.casts ? casting : group.receives ? flat : panels;
      instances.push(new MeshInstance(mesh, group.material));
    }
    if (casting.length) this.add('Architecture and street furniture', casting, true, true);
    if (flat.length) this.add('Surface paint', flat, false, true);
    if (panels.length) this.add('Sign and window faces', panels, false, false);
    this.groups.clear();
  }

  private group(material: StandardMaterial, casts: boolean, receives = true): Group {
    const key = `${material.id}:${casts}:${receives}`;
    let group = this.groups.get(key);
    if (!group) {
      group = { material, casts, receives, positions: [], normals: [], uv: [], indices: [] };
      this.groups.set(key, group);
    }
    return group;
  }

  private indices(group: Group, u: number, v: number): void {
    const index = group.positions.length / 3;
    group.indices.push(index, index + 1, index + 2, index, index + 2, index + 3);
    group.uv.push(0, 0, u, 0, u, v, 0, v);
  }

  private add(name: string, meshInstances: MeshInstance[], castShadows: boolean, receiveShadows: boolean): void {
    const entity = new Entity(name);
    entity.addComponent('render', { meshInstances, castShadows, receiveShadows });
    this.parent.addChild(entity);
  }
}
