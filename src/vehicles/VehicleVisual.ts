import { Color, Entity, Mesh, MeshInstance, PIXELFORMAT_RGBA8, PRIMITIVE_TRIANGLES, StandardMaterial, Texture,
  type GraphicsDevice } from 'playcanvas';
import { gameConfig, packTailLamps, trackRollerRadius, wheelNodes, type PackColor, type PackModel, type VehicleSpec } from '../config.ts';
import { RAD_TO_DEG, TAU } from '../math.ts';
import { surface } from '../world/Art.ts';
import { StaticMesh } from '../world/StaticMesh.ts';

type Wheel = { steer: Entity; spin: Entity; radius: number };
export type VehicleAppearance = { model: PackModel; color: PackColor };
type Lamps = { meshes: readonly MeshInstance[]; off: StandardMaterial; night: StandardMaterial };

const finishes = new WeakMap<StandardMaterial, Map<string, StandardMaterial>>();

function finish(base: StandardMaterial, key: string, configure: (material: StandardMaterial) => void): StandardMaterial {
  let variants = finishes.get(base);
  if (!variants) {
    variants = new Map();
    finishes.set(base, variants);
  }
  const cached = variants.get(key);
  if (cached) return cached;
  const material = base.clone();
  configure(material);
  material.update();
  variants.set(key, material);
  return material;
}

function emissive(base: StandardMaterial, color: string, intensity: number, maskDevice?: GraphicsDevice): StandardMaterial {
  return finish(base, `${color}/${intensity}`, material => {
    material.emissive = new Color().fromString(color);
    material.emissiveIntensity = intensity;
    if (maskDevice) {
      // Only the headlight lenses use column 4 of the 16-column Kenney vehicle palette.
      const pixels = new Uint8Array(16 * 4);
      pixels.fill(255, 3 * 4, 4 * 4);
      material.emissiveMap = Texture.createDataTexture2D(maskDevice, 'Kenney headlight mask', 16, 1, PIXELFORMAT_RGBA8, [pixels]);
    }
  });
}

function findEntity(model: Entity, name: string): Entity {
  const entity = model.findByName(name);
  if (!(entity instanceof Entity)) throw new Error(`Araç modeli parçası bulunamadı (${name}).`);
  return entity;
}

function lamps(model: Entity, name: string, color: string, intensity: number, useMask = false): Lamps {
  const meshes = findEntity(model, name).render!.meshInstances;
  const base = meshes[0].material as StandardMaterial;
  return { meshes, off: base, night: emissive(base, color, intensity, useMask ? meshes[0].mesh!.device : undefined) };
}

function setLamps({ meshes }: Lamps, material: StandardMaterial): void {
  for (const mesh of meshes) if (mesh.material !== material) mesh.material = material;
}

function lampIntensity(lamp: Lamps): number {
  const material = lamp.meshes[0].material as StandardMaterial;
  return material === lamp.off ? 0 : material.emissiveIntensity;
}

const cabinMaterials = new WeakMap<GraphicsDevice, { upholstery: StandardMaterial; trim: StandardMaterial }>();

function buildCabin(parent: Entity, model: Entity, spec: VehicleSpec, pack?: PackModel): void {
  if (model.findByName('cabin-seats')) return;
  const device = model.findComponents('render').flatMap(render => render.meshInstances).find(mesh => mesh.mesh)?.mesh?.device;
  if (!device) return;
  let finishes = cabinMaterials.get(device);
  if (!finishes) {
    finishes = { upholstery: surface('Vehicle upholstery', '#574639', 0.2), trim: surface('Vehicle cabin trim', '#20272a', 0.18) };
    cabinMaterials.set(device, finishes);
  }
  const cabin = new Entity('Vehicle cabin details');
  parent.addChild(cabin);
  const mesh = new StaticMesh(device, cabin);
  const positions = pack?.tracks ?? pack?.wheels.map(wheel => wheel.position);
  const offset = pack ? 0 : spec.modelOffsetZ;
  const front = positions ? (positions[0][2] + positions[1][2]) * 0.5 : -spec.wheelbase * 0.5;
  const rear = positions ? (positions[2][2] + positions[3][2]) * 0.5 : spec.wheelbase * 0.5;
  const frontAxle = front + offset;
  const rearAxle = rear + offset;
  const width = Math.min(spec.halfWidth * 1.22, 1.38);
  const frontSeat = frontAxle + 0.93;
  const rearSeat = rearAxle - 0.52;
  const seatBase = 0.72 + Math.max(0, spec.height - 1.55) * 0.18;
  for (const x of [-width * 0.25, width * 0.25]) {
    mesh.box(finishes.upholstery, x, seatBase, frontSeat - 0.02, 0.34, 0.11, 0.38);
    mesh.box(finishes.upholstery, x, seatBase + 0.24, frontSeat + 0.20, 0.32, 0.37, 0.19);
    mesh.box(finishes.upholstery, x, seatBase + 0.45, frontSeat + 0.42, 0.22, 0.14, 0.14);
    mesh.box(finishes.upholstery, x, seatBase, rearSeat - 0.05, 0.38, 0.11, 0.40);
    mesh.box(finishes.upholstery, x, seatBase + 0.24, rearSeat + 0.18, 0.38, 0.36, 0.16);
  }
  const dashZ = frontAxle + 0.55;
  const wheelZ = frontAxle + 0.73;
  mesh.box(finishes.trim, 0, seatBase + 0.32, dashZ, width, 0.12, 0.25);
  mesh.box(finishes.trim, 0, 0.67, (dashZ + rearSeat) * 0.5, width * 0.9, 0.035, Math.max(0.45, rearSeat - dashZ));
  const x = -width * 0.28;
  const y = seatBase + 0.42;
  const steeringMesh = new Mesh(device);
  const wheelPositions: number[] = [], wheelNormals: number[] = [], wheelIndices: number[] = [];
  const segments = 14, sides = 6, radius = 0.135, tube = 0.016;
  const point = (i: number, j: number): [number, number, number] => {
    const angle = i / segments * TAU, section = j / sides * TAU;
    const radial = radius + tube * Math.cos(section);
    return [x + radial * Math.cos(angle), y + radial * Math.sin(angle), wheelZ + tube * Math.sin(section)];
  };
  for (let i = 0; i < segments; i++) for (let j = 0; j < sides; j++) {
    const a = point(i, j), b = point(i + 1, j), c = point(i + 1, j + 1), d = point(i, j + 1);
    for (const triangle of [[a, b, c], [a, c, d]]) {
      const [p, q, r] = triangle;
      const ab = q.map((value, axis) => value - p[axis]);
      const ac = r.map((value, axis) => value - p[axis]);
      const normal = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
      const length = Math.hypot(...normal) || 1;
      const start = wheelPositions.length / 3;
      for (const vertex of triangle) {
        wheelPositions.push(...vertex);
        wheelNormals.push(...normal.map(value => value / length));
      }
      wheelIndices.push(start, start + 1, start + 2);
    }
  }
  steeringMesh.setPositions(wheelPositions);
  steeringMesh.setNormals(wheelNormals);
  steeringMesh.setIndices(wheelIndices);
  steeringMesh.update(PRIMITIVE_TRIANGLES);
  const steering = new Entity('Cabin steering wheel');
  steering.addComponent('render', { meshInstances: [new MeshInstance(steeringMesh, finishes.trim)], castShadows: false, receiveShadows: false });
  cabin.addChild(steering);
  mesh.box(finishes.trim, x, y, wheelZ, 0.065, 0.065, 0.035);
  mesh.box(finishes.trim, x, y - 0.065, wheelZ, 0.025, 0.12, 0.024);
  mesh.box(finishes.trim, x - 0.052, y - 0.005, wheelZ, 0.11, 0.025, 0.024);
  mesh.finish();
}

export class VehicleVisual {
  private readonly wheels: Wheel[];
  private readonly steering: Entity[] = [];
  private readonly headlamps?: Lamps;
  private readonly rearLamps?: { tail: Lamps; brake: StandardMaterial };
  private lastTravel = NaN;
  private lastSteering = NaN;

  constructor(parent: Entity, model: Entity, spec: VehicleSpec, readonly appearance?: VehicleAppearance) {
    const pack = appearance?.model;
    const visual = new Entity('Vehicle visual');
    parent.addChild(visual);
    visual.addChild(model);
    if (!pack) {
      model.setLocalPosition(0, 0, spec.modelOffsetZ);
      model.setLocalEulerAngles(0, 180, 0);
      model.setLocalScale(spec.scaleX, spec.scaleY, spec.scaleZ);
    } else {
      const paint = appearance.color.paint;
      if (paint) {
        for (const mesh of findEntity(model, 'body').render!.meshInstances) {
          const base = mesh.material;
          if (!(base instanceof StandardMaterial) || base.name !== 'paint') continue;
          mesh.material = finish(base, paint, material => {
            material.diffuseMap = null;
            material.diffuse = new Color().fromString(paint);
          });
        }
      }
      if (model.findByName('tail-lamps')) {
        const tail = packTailLamps;
        const taillights = lamps(model, 'tail-lamps', tail.color, tail.night);
        this.rearLamps = { tail: taillights, brake: emissive(taillights.off, tail.color, tail.brake) };
      }
    }

    const headlights = gameConfig.headlights;
    if (!pack || pack.headlightMount) {
      this.headlamps = lamps(model, pack ? 'headlamps' : 'body', headlights.color, headlights.emission, !pack);
    }
    buildCabin(visual, model, spec, pack);

    this.wheels = wheelNodes.flatMap((name, index) => {
      if (pack?.tracks) {
        const steer = findEntity(model, name.replace('wheel-', 'track-'));
        if (index < 2) this.steering.push(steer);
        return [1, 2, 3].map(number => ({ steer, spin: findEntity(steer, `roller-${number}`), radius: trackRollerRadius }));
      }
      const wheel = findEntity(model, name);
      const { x, y, z } = wheel.getLocalPosition();
      const steer = new Entity(`${name} steering`);
      const spin = new Entity(`${name} spin`);
      wheel.parent?.removeChild(wheel);
      wheel.setLocalPosition(0, 0, 0);
      if (pack) {
        steer.setLocalPosition(x, y, z);
      } else {
        steer.setLocalPosition(-x * spec.scaleX, y * spec.scaleY, -z * spec.scaleZ + spec.modelOffsetZ);
        wheel.setLocalEulerAngles(0, 180, 0);
        wheel.setLocalScale(spec.scaleX, spec.scaleY, spec.scaleY);
      }
      spin.addChild(wheel);
      steer.addChild(spin);
      visual.addChild(steer);
      if (index < 2) this.steering.push(steer);
      return { steer, spin, radius: pack ? pack.wheels[index].radius : spec.wheelRadius };
    });
  }

  sync(travel: number, steering: number, night: boolean, braking: boolean): void {
    if (steering !== this.lastSteering) {
      for (const pivot of this.steering) pivot.setLocalEulerAngles(0, steering * RAD_TO_DEG, 0);
      this.lastSteering = steering;
    }
    if (travel !== this.lastTravel) {
      for (const wheel of this.wheels) wheel.spin.setLocalEulerAngles((-travel / wheel.radius % TAU) * RAD_TO_DEG, 0, 0);
      this.lastTravel = travel;
    }
    if (this.headlamps) setLamps(this.headlamps, night ? this.headlamps.night : this.headlamps.off);
    if (this.rearLamps) {
      const { tail, brake } = this.rearLamps;
      setLamps(tail, braking ? brake : night ? tail.night : tail.off);
    }
  }

  get headlightIntensity(): number { return this.headlamps ? lampIntensity(this.headlamps) : 0; }

  snapshot() {
    if (!this.appearance) return undefined;
    return {
      id: this.appearance.model.id,
      head: this.headlightIntensity, tail: this.rearLamps ? lampIntensity(this.rearLamps.tail) : 0,
      wheels: this.wheels.map(({ steer, spin, radius }) => ({
        steer: steer.getLocalEulerAngles().y, spin: spin.getLocalEulerAngles().x, radius,
        position: steer.getLocalPosition().toArray(),
      })),
    };
  }
}
