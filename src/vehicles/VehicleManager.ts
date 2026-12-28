import type { Entity, StandardMaterial } from 'playcanvas';
import { vehicleSpecs } from '../config.ts';
import type { AssetManager } from '../assets/AssetManager.ts';
import type { CollisionWorld } from '../world/CollisionWorld.ts';
import { VehicleController } from './VehicleController.ts';

export class VehicleManager {
  readonly all: VehicleController[];

  constructor(parent: Entity, assets: AssetManager, collisions: CollisionWorld, contactShadow: StandardMaterial) {
    this.all = Array.from({ length: 6 }, (_, index) => {
      const spec = vehicleSpecs[index % vehicleSpecs.length];
      const vehicle = new VehicleController(index + 1, spec, assets.model(`cars/${spec.asset}`), contactShadow, collisions);
      parent.addChild(vehicle.root);
      return vehicle;
    });
  }

  showMenuVehicles(): void {
    this.all[0].activate(8, 5.7, 0);
    this.all[1].activate(-3.1, -7.65, Math.PI);
    this.all[2].activate(4.3, -7.65, 0);
  }

  hideMenuVehicles(): void {
    for (const vehicle of this.all) vehicle.deactivate();
  }

  available(modelIndex: number): VehicleController | undefined {
    const asset = vehicleSpecs[modelIndex % vehicleSpecs.length].asset;
    return this.all.find(vehicle => !vehicle.active && vehicle.spec.asset === asset)
      ?? this.all.find(vehicle => !vehicle.active);
  }

  beginStep(): void {
    for (const vehicle of this.all) vehicle.beginStep();
  }

  syncView(alpha: number): void {
    for (const vehicle of this.all) vehicle.syncView(alpha);
  }
}
