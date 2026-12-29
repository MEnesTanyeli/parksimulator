import { Color, Entity, TONEMAP_NEUTRAL, Vec3, type AppBase } from 'playcanvas';
import { layout, pilotSedan } from '../config.ts';
import { angleDelta, clamp, damp, RAD_TO_DEG } from '../math.ts';
import type { VehicleController } from '../vehicles/VehicleController.ts';
import type { CollisionWorld } from '../world/CollisionWorld.ts';
import type { GameInput } from './Input.ts';
import type { PlayerController } from './PlayerController.ts';

const defaultTilt = 0.46;
const followDistance = 6.15;

export class CameraController {
  readonly entity = new Entity('Player view');
  yaw: number = layout.playerStart.yaw;
  pitch: number = layout.playerStart.pitch;
  private yawTarget: number = layout.playerStart.yaw;
  private pitchTarget: number = layout.playerStart.pitch;
  private orbit = 0;
  private tilt = defaultTilt;
  private chaseYaw = 0;
  private chaseTilt = defaultTilt;
  private chaseDistance = followDistance;
  private clearDistance = followDistance;
  private lastLook = 0;
  private menuTime = 0;
  private readonly look = { x: 0, y: 0 };
  private readonly focus = new Vec3();
  private readonly destination = new Vec3();
  private readonly delta = new Vec3();
  private readonly screenPoint = new Vec3();

  constructor(app: AppBase, private readonly canvas: HTMLCanvasElement, private readonly collisions: CollisionWorld) {
    this.entity.addComponent('camera', {
      nearClip: 0.065, farClip: 155, fov: 52, horizontalFov: false, toneMapping: TONEMAP_NEUTRAL,
      clearColor: new Color().fromString('#b4c8ca'),
    });
    app.root.addChild(this.entity);
    this.showMenu(0);
  }

  showMenu(dt: number): void {
    this.menuTime += dt;
    const drift = Math.sin(this.menuTime * 0.16) * 1.45;
    this.entity.camera!.fov = 48;
    this.entity.setPosition(21.7 + drift, 12.6, 25.8 - drift * 0.36);
    this.entity.lookAt(-3.65, 1.03, 2.66);
  }

  enter(vehicle: VehicleController): void {
    this.orbit = 0;
    this.tilt = defaultTilt;
    this.chaseYaw = vehicle.viewPose.yaw;
    this.lastLook = 0;
    this.chase(vehicle, 1, true);
  }

  exit(yaw: number): void {
    this.yaw = this.yawTarget = yaw;
    this.pitch = this.pitchTarget = -0.045;
  }

  update(dt: number, input: GameInput, player: PlayerController, vehicle: VehicleController | null): void {
    input.consumeLook(this.look);
    if (vehicle) {
      this.orbit = clamp(this.orbit - this.look.x * 0.0036, -Math.PI, Math.PI);
      this.tilt = clamp(this.tilt + this.look.y * 0.003, 0.13, 1.07);
      if (this.look.x || this.look.y) this.lastLook = 1.15;
      this.lastLook = Math.max(0, this.lastLook - dt);
      if (this.lastLook === 0 && Math.abs(vehicle.viewPose.speed) > 1.7) this.orbit *= 1 - damp(2.6, dt);
      this.chase(vehicle, dt);
      return;
    }
    this.yawTarget -= this.look.x * 0.00265;
    this.pitchTarget = clamp(this.pitchTarget - this.look.y * 0.00265, -1.32, 1.32);
    const smoothing = damp(36, dt);
    this.yaw += (this.yawTarget - this.yaw) * smoothing;
    this.pitch += (this.pitchTarget - this.pitch) * smoothing;
    this.entity.camera!.fov = 61;
    this.entity.setPosition(player.x, player.eyeHeight + player.bob, player.z);
    this.entity.setEulerAngles(this.pitch * RAD_TO_DEG, this.yaw * RAD_TO_DEG, 0);
  }

  private chase(vehicle: VehicleController, dt: number, instant = false): void {
    const { x, z, yaw, speed } = vehicle.viewPose;
    const profile = vehicle.visual.color ? pilotSedan.camera : null;
    this.chaseYaw += angleDelta(this.chaseYaw, yaw + this.orbit) * (instant ? 1 : damp(6.5, dt));
    const distance = (profile?.distance ?? followDistance) + Math.min(0.55, Math.abs(speed) * 0.075);
    const tracking = instant ? 1 : damp(9, dt);
    this.chaseTilt += (this.tilt - this.chaseTilt) * tracking;
    this.chaseDistance += (distance - this.chaseDistance) * tracking;
    const level = Math.cos(this.chaseTilt) * this.chaseDistance;
    const focusZ = profile?.z ?? -0.55;
    this.focus.set(x + Math.sin(yaw) * focusZ, profile?.height ?? (0.92 + vehicle.spec.height * 0.18), z + Math.cos(yaw) * focusZ);
    this.destination.set(
      this.focus.x + Math.sin(this.chaseYaw) * level,
      this.focus.y + Math.sin(this.chaseTilt) * this.chaseDistance,
      this.focus.z + Math.cos(this.chaseYaw) * level,
    );
    const allowedDistance = this.chaseDistance * this.collisions.cameraFraction(this.focus, this.destination);
    // Pull in at the obstacle and ease back out when the ray clears its edge.
    const recovery = this.clearDistance + (allowedDistance - this.clearDistance) * damp(6, dt);
    this.clearDistance = instant ? allowedDistance : Math.min(allowedDistance, recovery);
    this.destination.lerp(this.focus, this.destination, this.clearDistance / this.chaseDistance);
    this.entity.camera!.fov = 57;
    this.entity.setPosition(this.destination);
    this.entity.lookAt(this.focus);
  }

  project(target: Vec3): Vec3 {
    this.delta.sub2(target, this.entity.getPosition());
    const forward = this.entity.forward.dot(this.delta);
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (forward < 0.2) {
      return this.screenPoint.set(this.entity.right.dot(this.delta) >= 0 ? width + 100 : -100, height * 0.54, -1);
    }
    return this.entity.camera!.worldToScreen(target, this.screenPoint, width, height);
  }
}
