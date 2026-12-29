import { Color, Entity, StandardMaterial, type MeshInstance } from 'playcanvas';
import { pilotSedan, wheelNodes, type PilotSedanColor, type VehicleSpec } from '../config.ts';
import { RAD_TO_DEG, TAU } from '../math.ts';

type Wheel = { steer: Entity; spin: Entity; front: boolean; radius: number };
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

function emissive(base: StandardMaterial, color: string, intensity: number): StandardMaterial {
  return finish(base, `${color}/${intensity}`, material => {
    material.emissive = new Color().fromString(color);
    material.emissiveIntensity = intensity;
  });
}

function findEntity(model: Entity, name: string): Entity {
  const entity = model.findByName(name);
  if (!(entity instanceof Entity)) throw new Error(`Araç modeli parçası bulunamadı (${name}).`);
  return entity;
}

function lamps(model: Entity, name: string, color: string, intensity: number): Lamps {
  const meshes = findEntity(model, name).render!.meshInstances;
  const base = meshes[0].material as StandardMaterial;
  return { meshes, off: base, night: emissive(base, color, intensity) };
}

function setLamps({ meshes }: Lamps, material: StandardMaterial): void {
  for (const mesh of meshes) if (mesh.material !== material) mesh.material = material;
}

function lampIntensity(lamp: Lamps): number {
  const material = lamp.meshes[0].material as StandardMaterial;
  return material === lamp.off ? 0 : material.emissiveIntensity;
}

export class VehicleVisual {
  private readonly wheels: Wheel[];
  private readonly lights?: { head: Lamps; tail: Lamps; brake: StandardMaterial };
  private lastTravel = NaN;
  private lastSteering = NaN;

  constructor(parent: Entity, model: Entity, spec: VehicleSpec, readonly color?: PilotSedanColor) {
    const visual = new Entity('Vehicle visual');
    parent.addChild(visual);
    visual.addChild(model);
    if (!color) {
      model.setLocalPosition(0, 0, spec.modelOffsetZ);
      model.setLocalEulerAngles(0, 180, 0);
      model.setLocalScale(spec.scaleX, spec.scaleY, spec.scaleZ);
    } else {
      if (color.paint) {
        const paint = color.paint;
        for (const mesh of findEntity(model, 'body').render!.meshInstances) {
          const base = mesh.material;
          if (!(base instanceof StandardMaterial) || base.name !== 'paint') continue;
          mesh.material = finish(base, paint, material => {
            material.diffuseMap = null;
            material.diffuse = new Color().fromString(paint);
          });
        }
      }
      const { head, tail } = pilotSedan.lamps;
      const headlights = lamps(model, 'headlamps', head.color, head.intensity);
      const taillights = lamps(model, 'tail-lamps', tail.color, tail.night);
      this.lights = { head: headlights, tail: taillights, brake: emissive(taillights.off, tail.color, tail.brake) };
    }

    this.wheels = wheelNodes.map((name, index) => {
      const wheel = findEntity(model, name);
      const { x, y, z } = wheel.getLocalPosition();
      const steer = new Entity(`${name} steering`);
      const spin = new Entity(`${name} spin`);
      wheel.parent?.removeChild(wheel);
      wheel.setLocalPosition(0, 0, 0);
      if (color) {
        steer.setLocalPosition(x, y, z);
      } else {
        steer.setLocalPosition(-x * spec.scaleX, y * spec.scaleY, -z * spec.scaleZ + spec.modelOffsetZ);
        wheel.setLocalEulerAngles(0, 180, 0);
        wheel.setLocalScale(spec.scaleX, spec.scaleY, spec.scaleY);
      }
      spin.addChild(wheel);
      steer.addChild(spin);
      visual.addChild(steer);
      return { steer, spin, front: index < 2, radius: color ? pilotSedan.wheels[index].radius : spec.wheelRadius };
    });
  }

  sync(travel: number, steering: number, night: boolean, braking: boolean): void {
    if (steering !== this.lastSteering || travel !== this.lastTravel) {
      for (const wheel of this.wheels) {
        if (wheel.front && steering !== this.lastSteering) wheel.steer.setLocalEulerAngles(0, steering * RAD_TO_DEG, 0);
        if (travel !== this.lastTravel) wheel.spin.setLocalEulerAngles((-travel / wheel.radius % TAU) * RAD_TO_DEG, 0, 0);
      }
      this.lastSteering = steering;
      this.lastTravel = travel;
    }
    if (this.lights) {
      const { head, tail, brake } = this.lights;
      setLamps(head, night ? head.night : head.off);
      setLamps(tail, braking ? brake : night ? tail.night : tail.off);
    }
  }

  snapshot() {
    if (!this.lights) return undefined;
    return {
      id: pilotSedan.id,
      head: lampIntensity(this.lights.head), tail: lampIntensity(this.lights.tail),
      wheels: this.wheels.map(({ steer, spin, radius }) => ({
        steer: steer.getLocalEulerAngles().y, spin: spin.getLocalEulerAngles().x, radius,
        position: steer.getLocalPosition().toArray(),
      })),
    };
  }
}
