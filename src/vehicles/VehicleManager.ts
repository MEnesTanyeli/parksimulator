import { Color, Entity, type StandardMaterial } from 'playcanvas';
import { extraSedans, gameConfig, pilotSedan, sedanSpec, vehicleSpecs, type PackModel, type VehicleClass, type VehicleSpec } from '../config.ts';
import type { AssetManager } from '../assets/AssetManager.ts';
import type { CollisionWorld } from '../world/CollisionWorld.ts';
import { VehicleController } from './VehicleController.ts';
import type { VehicleAppearance } from './VehicleVisual.ts';

const originalFleetSize = vehicleSpecs.length * 2;

export class VehicleManager {
  readonly all: VehicleController[];
  private readonly catalogue = extraSedans.map(model => ({ model, spec: sedanSpec(model) }));
  private readonly loading = new Map<number, Promise<void>>();
  private readonly headlightRig = new Entity('Vehicle headlight beams');
  private readonly beams: Entity[];
  private litVehicle: VehicleController | null = null;

  constructor(private readonly parent: Entity, private readonly assets: AssetManager,
    private readonly collisions: CollisionWorld, private readonly contactShadow: StandardMaterial,
    private readonly enabled: (key: string) => boolean) {
    this.all = Array.from({ length: originalFleetSize }, (_, index) => {
      const spec = vehicleSpecs[index % vehicleSpecs.length];
      const variant = Math.floor(index / vehicleSpecs.length) % pilotSedan.colors.length;
      const appearance = assets.usesPilotSedan && spec.asset === 'sedan' ? { model: pilotSedan, color: pilotSedan.colors[variant] } : undefined;
      return this.create(index + 1, spec, assets.model(`cars/${spec.asset}`), appearance);
    });

    this.headlightRig.enabled = false;
    parent.addChild(this.headlightRig);
    const { color, intensity, range, pitch, innerCone, outerCone } = gameConfig.headlights;
    this.beams = ['Left', 'Right'].map(side => {
      const beam = new Entity(`${side} headlight beam`);
      this.headlightRig.addChild(beam);
      beam.addComponent('light', { type: 'spot', color: new Color().fromString(color), intensity, range,
        innerConeAngle: innerCone, outerConeAngle: outerCone, castShadows: false });
      beam.setLocalEulerAngles(pitch, 0, 0);
      return beam;
    });
  }

  get headlightVehicleId(): number | null { return this.litVehicle?.id ?? null; }

  isEnabled(vehicle: VehicleController): boolean {
    const model = this.catalogue.find(entry => entry.model.saveId === vehicle.id)?.model;
    return this.enabled(model?.id ?? `cars/${vehicle.spec.asset}`);
  }

  showMenuVehicles(): void {
    this.all[0].activate(8, 5.7, 0);
    this.all[1].activate(-3.1, -7.65, Math.PI);
    this.all[2].activate(4.3, -7.65, 0);
  }

  hideMenuVehicles(): void {
    for (const vehicle of this.all) vehicle.deactivate();
  }

  get(id: number): VehicleController | undefined { return this.all.find(vehicle => vehicle.id === id); }

  available(category: VehicleClass, variant: number, fits: (spec: VehicleSpec) => boolean): number | undefined {
    const choices = this.catalogue.filter(({ model, spec }) => spec.category === category && fits(spec)
      && this.assets.hasLocalModel(model) && this.enabled(model.id) && !this.get(model.saveId)?.active).map(({ model }) => model.saveId);
    for (const vehicle of this.all) {
      if (vehicle.id <= originalFleetSize && vehicle.spec.category === category && this.isEnabled(vehicle)
        && !vehicle.active && fits(vehicle.spec)) choices.push(vehicle.id);
    }
    return choices[Math.floor(variant * choices.length)];
  }

  async load(id: number): Promise<void> {
    if (this.get(id)) return;
    const entry = this.catalogue.find(({ model }) => model.saveId === id);
    if (!entry) return;
    let pending = this.loading.get(id);
    if (!pending) {
      pending = this.loadExtra(entry.model, entry.spec).finally(() => this.loading.delete(id));
      this.loading.set(id, pending);
    }
    await pending;
  }

  private async loadExtra(model: PackModel, spec: VehicleSpec): Promise<void> {
    const render = await this.assets.localModel(model);
    if (render) {
      try {
        this.all.push(this.create(model.saveId, spec, render, { model, color: model.colors[0] }));
        return;
      } catch (error) {
        console.warn(`Araç parçaları yüklenemedi (${model.id}).`, error);
      }
    }
    const fallback = model.category === 'large' ? 'cars/suv-luxury' : 'cars/sedan';
    const appearance = fallback === 'cars/sedan' && this.assets.usesPilotSedan ? { model: pilotSedan, color: model.colors[0] } : undefined;
    this.all.push(this.create(model.saveId, sedanSpec(model, false), this.assets.model(fallback), appearance));
  }

  private create(id: number, spec: VehicleSpec, model: Entity, appearance?: VehicleAppearance): VehicleController {
    const vehicle = new VehicleController(id, spec, model, this.contactShadow, this.collisions, appearance);
    this.parent.addChild(vehicle.root);
    return vehicle;
  }

  beginStep(): void {
    for (const vehicle of this.all) vehicle.beginStep();
  }

  syncView(alpha: number, night: boolean, focus: VehicleController | null): void {
    for (const vehicle of this.all) vehicle.syncView(alpha, night);

    const mount = focus?.headlightMount;
    const target = night && mount && focus?.active ? focus : null;
    if (target === this.litVehicle) return;
    this.litVehicle = target;
    this.headlightRig.enabled = false;
    if (!target || !mount) return;

    const [x, y, z] = mount;
    this.headlightRig.reparent(target.root);
    this.headlightRig.setLocalPosition(0, y, z);
    this.beams[0].setLocalPosition(-x, 0, 0);
    this.beams[1].setLocalPosition(x, 0, 0);
    this.headlightRig.enabled = true;
  }
}
