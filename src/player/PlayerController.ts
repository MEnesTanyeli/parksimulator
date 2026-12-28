import { layout } from '../config.ts';
import { approach } from '../math.ts';
import type { CollisionWorld } from '../world/CollisionWorld.ts';
import type { GameInput } from './Input.ts';

export class PlayerController {
  readonly radius = 0.31;
  readonly eyeHeight = 1.68;
  x: number = layout.playerStart.x;
  z: number = layout.playerStart.z;
  bob = 0;
  private velocityX = 0;
  private velocityZ = 0;
  private stride = 0;

  constructor(private readonly collisions: CollisionWorld) {}

  moveTo(x: number, z: number): void {
    this.x = x;
    this.z = z;
    this.velocityX = 0;
    this.velocityZ = 0;
    this.bob = 0;
  }

  update(dt: number, input: GameInput, yaw: number): void {
    const forward = input.forward;
    const side = input.steer;
    const magnitude = Math.hypot(forward, side) || 1;
    const speed = (input.run ? 5.65 : 3.35) / magnitude;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    // The original prototype's camera-relative basis, with acceleration and wall sliding.
    this.velocityX = approach(this.velocityX, (cos * side - sin * forward) * speed, dt * 20);
    this.velocityZ = approach(this.velocityZ, (-sin * side - cos * forward) * speed, dt * 20);
    const x = this.x + this.velocityX * dt;
    const z = this.z + this.velocityZ * dt;
    let travelled = 0;
    if (!this.collisions.blocksPerson(x, this.z, this.radius)) {
      travelled += Math.abs(this.x - x);
      this.x = x;
    }
    if (!this.collisions.blocksPerson(this.x, z, this.radius)) {
      travelled += Math.abs(this.z - z);
      this.z = z;
    }
    this.stride += travelled * 4.3;
    const lift = Math.min(travelled / dt * 0.006, 0.028) * Math.sin(this.stride);
    this.bob = approach(this.bob, lift, dt * 0.25);
  }
}
