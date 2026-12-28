import { Entity, math, type StandardMaterial } from 'playcanvas';
import { gameConfig, vehicleClasses, type VehicleSpec } from '../config.ts';
import { angleDelta, approach, clamp, createBox, overlapsCircle, RAD_TO_DEG, setBoxPose, TAU, type Box } from '../math.ts';
import type { GameInput } from '../player/Input.ts';
import type { PlayerController } from '../player/PlayerController.ts';
import type { CollisionWorld } from '../world/CollisionWorld.ts';

export class VehicleController {
  readonly root: Entity;
  readonly box: Box;
  readonly viewPose = { x: 0, z: 0, yaw: 0, speed: 0 };
  speed = 0;
  steering = 0;
  private contact: Box | 'boundary' | null = null;
  private contactCooldown = 0;
  private wheelAngle = 0;
  private directionWait = 0;
  private readonly previousPose = { x: 0, z: 0, yaw: 0, speed: 0, steering: 0, wheelAngle: 0 };
  private readonly probe: Box;
  private readonly wheels: { steer: Entity; spin: Entity; front: boolean }[] = [];

  constructor(
    readonly id: number,
    readonly spec: VehicleSpec,
    model: Entity,
    shadow: StandardMaterial,
    private readonly collisions: CollisionWorld,
  ) {
    this.root = new Entity(`Vehicle ${id} · ${spec.label}`);
    this.box = createBox(0, 0, spec.halfWidth, spec.halfLength);
    this.probe = createBox(0, 0, spec.halfWidth, spec.halfLength);
    collisions.vehicles.push(this.box);

    for (const name of ['wheel-front-left', 'wheel-front-right', 'wheel-back-left', 'wheel-back-right']) {
      const wheel = model.findByName(name) as Entity;
      const local = wheel.getLocalPosition();
      const axle = new Entity(name + ' axle');
      axle.setLocalPosition(-local.x * spec.scaleX, local.y * spec.scaleY, -local.z * spec.scaleZ + spec.modelOffsetZ);
      const spin = new Entity('Wheel rotation');
      wheel.parent?.removeChild(wheel);
      wheel.setLocalPosition(0, 0, 0);
      wheel.setLocalEulerAngles(0, 180, 0);
      wheel.setLocalScale(spec.scaleX, spec.scaleY, spec.scaleY);
      spin.addChild(wheel);
      axle.addChild(spin);
      this.root.addChild(axle);
      this.wheels.push({ steer: axle, spin, front: name.includes('front') });
    }
    model.setLocalPosition(0, 0, spec.modelOffsetZ);
    model.setLocalEulerAngles(0, 180, 0);
    model.setLocalScale(spec.scaleX, spec.scaleY, spec.scaleZ);
    this.root.addChild(model);

    const contact = new Entity('Underbody contact shadow');
    contact.addComponent('render', { type: 'plane', material: shadow, castShadows: false, receiveShadows: false });
    contact.setLocalPosition(0, 0.018, 0);
    contact.setLocalScale(spec.halfWidth * 2.65, 1, spec.halfLength * 2.16);
    this.root.addChild(contact);
    this.deactivate();
  }

  get x(): number { return this.box.x; }
  get z(): number { return this.box.z; }
  get yaw(): number { return this.box.yaw; }
  get active(): boolean { return this.box.enabled; }

  activate(x: number, z: number, yaw: number): void {
    this.box.enabled = true;
    this.root.enabled = true;
    this.place(x, z, yaw);
    this.wheelAngle = 0;
    this.contact = null;
    this.contactCooldown = 0;
    this.stop();
    this.beginStep();
    this.syncView(1);
  }

  deactivate(): void {
    this.stop();
    this.box.enabled = false;
    this.root.enabled = false;
  }

  stop(): void {
    this.speed = 0;
    this.steering = 0;
    this.directionWait = 0;
  }

  private place(x: number, z: number, yaw: number): void {
    setBoxPose(this.box, x, z, yaw);
  }

  private tryMove(x: number, z: number, yaw: number, player: PlayerController | null): boolean {
    setBoxPose(this.probe, x, z, yaw);
    if (this.collisions.blocksVehicle(this.probe, this.box)) return false;
    if (player && overlapsCircle(this.probe, player.x, player.z, player.radius)) return false;
    this.place(x, z, yaw);
    return true;
  }

  drive(dt: number, input: GameInput, onImpact?: (speed: number, other: Box | 'boundary') => void): void {
    const handling = vehicleClasses[this.spec.category];
    const throttle = input.forward;
    this.directionWait = Math.max(0, this.directionWait - dt);
    if (input.handbrake) {
      this.speed = approach(this.speed, 0, handling.handbrake * dt);
    } else if (throttle * this.speed < 0) {
      this.speed = approach(this.speed, 0, handling.brake * dt);
      this.directionWait = 0.14;
    } else if (throttle && this.directionWait === 0) {
      const target = throttle > 0 ? this.spec.maxSpeed : -handling.reverseSpeed;
      const acceleration = throttle > 0 ? this.spec.acceleration : handling.reverseAcceleration;
      this.speed = approach(this.speed, target, acceleration * dt);
    } else {
      this.speed = approach(this.speed, 0, handling.coast * dt);
    }

    const grip = 1 - 0.53 * clamp(Math.abs(this.speed) / this.spec.maxSpeed, 0, 1);
    this.steering = approach(this.steering, -input.steer * handling.steering * grip, dt * handling.steeringRate);
    const distance = this.speed * dt;
    const yaw = this.yaw + distance / this.spec.wheelbase * Math.tan(this.steering);
    const midYaw = (yaw + this.yaw) * 0.5;
    const x = this.x - Math.sin(midYaw) * distance;
    const z = this.z - Math.cos(midYaw) * distance;
    setBoxPose(this.probe, x, z, yaw);
    const hit = distance === 0 ? null : this.collisions.vehicleContact(this.probe, this.box);
    if (hit) {
      if (this.contact !== hit) onImpact?.(Math.abs(this.speed), hit);
      this.contact = hit;
      this.contactCooldown = gameConfig.service.contactResetSeconds;
      this.speed = 0;
      return;
    }
    this.contactCooldown -= dt;
    if (this.contactCooldown <= 0) this.contact = null;
    if (distance === 0) return;
    this.place(x, z, yaw);
    this.wheelAngle = (this.wheelAngle - distance / this.spec.wheelRadius) % TAU;
  }

  follow(x: number, z: number, yaw: number, speed: number, yawRate: number, dt: number, player: PlayerController | null): boolean {
    const distance = Math.hypot(x - this.x, z - this.z);
    if (!this.tryMove(x, z, yaw, player)) {
      this.speed = 0;
      return false;
    }
    this.steering = approach(this.steering, clamp(yawRate * this.spec.wheelbase, -0.58, 0.58), dt * 4);
    this.speed = speed;
    this.wheelAngle = (this.wheelAngle - Math.sign(speed) * distance / this.spec.wheelRadius) % TAU;
    return true;
  }

  blocksPath(probe: Box): boolean { return this.collisions.blocksVehicle(probe, this.box); }

  beginStep(): void {
    if (!this.active) return;
    const previous = this.previousPose;
    previous.x = this.x;
    previous.z = this.z;
    previous.yaw = this.yaw;
    previous.speed = this.speed;
    previous.steering = this.steering;
    previous.wheelAngle = this.wheelAngle;
  }

  syncView(alpha: number): void {
    if (!this.active) return;
    const previous = this.previousPose;
    const pose = this.viewPose;
    pose.x = math.lerp(previous.x, this.x, alpha);
    pose.z = math.lerp(previous.z, this.z, alpha);
    pose.yaw = previous.yaw + angleDelta(previous.yaw, this.yaw) * alpha;
    pose.speed = math.lerp(previous.speed, this.speed, alpha);
    const steering = math.lerp(previous.steering, this.steering, alpha) * RAD_TO_DEG;
    const spin = (previous.wheelAngle + angleDelta(previous.wheelAngle, this.wheelAngle) * alpha) * RAD_TO_DEG;
    this.root.setPosition(pose.x, 0.006, pose.z);
    this.root.setEulerAngles(0, pose.yaw * RAD_TO_DEG, 0);
    for (const wheel of this.wheels) {
      if (wheel.front) wheel.steer.setLocalEulerAngles(0, steering, 0);
      wheel.spin.setLocalEulerAngles(spin, 0, 0);
    }
  }
}
