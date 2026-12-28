import { Vec3 } from 'playcanvas';
import type { CustomerManager } from '../customers/CustomerManager.ts';
import { departureRoute } from '../customers/Route.ts';
import type { VehicleController } from '../vehicles/VehicleController.ts';
import type { WorldManager } from '../world/WorldManager.ts';
import type { CameraController } from './CameraController.ts';
import type { PlayerController } from './PlayerController.ts';

export class InteractionManager {
  driving: VehicleController | null = null;
  near: VehicleController | null = null;
  private readonly playerEye = new Vec3();
  private readonly handle = new Vec3();

  constructor(
    private readonly player: PlayerController,
    private readonly world: WorldManager,
    private readonly customers: CustomerManager,
    private readonly camera: CameraController,
    private readonly feedback: (text: string) => void,
  ) {}

  refresh(): void {
    const vehicle = this.customers.current?.vehicle;
    this.near = null;
    if (this.driving || !vehicle || !this.customers.canEnter(vehicle)) return;

    const { box, spec } = vehicle;
    const dx = this.player.x - box.x;
    const dz = this.player.z - box.z;
    const side = dx * box.cos - dz * box.sin;
    const length = dx * box.sin + dz * box.cos;
    const doorX = Math.sign(side) * spec.halfWidth;
    if (Math.abs(side) < spec.halfWidth * 0.68 || Math.hypot(side - doorX, (length - spec.doorZ) * 0.87) > 1.38) return;
    this.playerEye.set(this.player.x, 1.19, this.player.z);
    this.handle.set(box.x + doorX * box.cos + spec.doorZ * box.sin, 1.075, box.z - doorX * box.sin + spec.doorZ * box.cos);
    if (this.world.hasSight(this.playerEye, this.handle)) this.near = vehicle;
  }

  use(): void {
    this.refresh();
    if (this.driving) {
      this.leave(this.driving);
    } else if (this.near) {
      this.driving = this.near;
      this.customers.enter(this.driving);
      this.camera.enter(this.driving);
      this.near = null;
    }
  }

  get prompt(): string {
    if (this.near) return 'Araca bin';
    if (!this.driving) return '';
    if (Math.abs(this.driving.speed) > 0.64) return '';
    return this.customers.canHandoff(this.driving) ? 'Aracı teslim et' : 'Araçtan in';
  }

  private leave(vehicle: VehicleController): void {
    if (Math.abs(vehicle.speed) > 0.64) {
      this.feedback('İnmek için önce dur');
      return;
    }
    const { box, spec } = vehicle;
    const width = box.halfWidth + this.player.radius + 0.125;
    const length = box.halfLength + this.player.radius + 0.18;
    const departure = this.customers.canHandoff(vehicle) ? departureRoute(vehicle) : null;
    const options = [[-width, spec.doorZ], [width, spec.doorZ], [0, length], [0, -length]];
    for (const [side, along] of options) {
      const x = box.x + side * box.cos + along * box.sin;
      const z = box.z - side * box.sin + along * box.cos;
      if (this.world.collisions.blocksPerson(x, z, this.player.radius + 0.04, box)) continue;
      if (departure?.passesNear(box, x, z, this.player.radius)) continue;
      if (departure) this.customers.handoff(vehicle, departure);
      vehicle.stop();
      this.player.moveTo(x, z);
      this.camera.exit(vehicle.yaw);
      this.driving = null;
      return;
    }
    this.feedback('Kapının yanında boş alan bırak');
  }
}
