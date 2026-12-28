export const RAD_TO_DEG = 180 / Math.PI;
export const TAU = 2 * Math.PI;

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function approach(value: number, target: number, delta: number): number {
  return value + clamp(target - value, -delta, delta);
}

export function angleDelta(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export function damp(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

export interface Footprint {
  x: number;
  z: number;
  halfWidth: number;
  halfLength: number;
}

export interface Box extends Footprint {
  yaw: number;
  sin: number;
  cos: number;
  enabled: boolean;
}

export function createBox(x: number, z: number, halfWidth: number, halfLength: number, yaw = 0): Box {
  return { x, z, halfWidth, halfLength, yaw, sin: Math.sin(yaw), cos: Math.cos(yaw), enabled: true };
}

export function setBoxPose(box: Box, x: number, z: number, yaw: number): void {
  box.x = x;
  box.z = z;
  if (box.yaw === yaw) return;
  box.yaw = yaw;
  box.sin = Math.sin(yaw);
  box.cos = Math.cos(yaw);
}

export function overlapsBox(a: Box, b: Box): boolean {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const reach = a.halfWidth + a.halfLength + b.halfWidth + b.halfLength;
  if (Math.abs(dx) >= reach || Math.abs(dz) >= reach) return false;

  const parallel = Math.abs(a.cos * b.cos + a.sin * b.sin);
  const crossed = Math.abs(a.cos * b.sin - a.sin * b.cos);
  return Math.abs(dx * a.cos - dz * a.sin) < a.halfWidth + b.halfWidth * parallel + b.halfLength * crossed
    && Math.abs(dx * a.sin + dz * a.cos) < a.halfLength + b.halfWidth * crossed + b.halfLength * parallel
    && Math.abs(dx * b.cos - dz * b.sin) < b.halfWidth + a.halfWidth * parallel + a.halfLength * crossed
    && Math.abs(dx * b.sin + dz * b.cos) < b.halfLength + a.halfWidth * crossed + a.halfLength * parallel;
}

export function overlapsCircle(box: Box, x: number, z: number, radius: number): boolean {
  const dx = x - box.x;
  const dz = z - box.z;
  const reach = box.halfWidth + box.halfLength + radius;
  if (Math.abs(dx) >= reach || Math.abs(dz) >= reach) return false;

  const outsideX = Math.max(0, Math.abs(dx * box.cos - dz * box.sin) - box.halfWidth);
  const outsideZ = Math.max(0, Math.abs(dx * box.sin + dz * box.cos) - box.halfLength);
  return outsideX * outsideX + outsideZ * outsideZ < radius * radius;
}
