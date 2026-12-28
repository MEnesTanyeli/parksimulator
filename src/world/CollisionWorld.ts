import { createBox, overlapsBox, overlapsCircle, type Box } from '../math.ts';

interface Obstacle extends Box {
  bottom: number;
  top: number;
}

interface Point3 { x: number; y: number; z: number }

// Flat, low-speed site: oriented boxes for cars and fixtures, a sliding circle for walking.
export class CollisionWorld {
  private readonly obstacles: Obstacle[] = [];
  readonly vehicles: Box[] = [];

  addObstacle(x: number, z: number, width: number, length: number, bottom: number, top: number, yaw = 0): Obstacle {
    const box = { ...createBox(x, z, width / 2, length / 2, yaw), bottom, top };
    this.obstacles.push(box);
    return box;
  }

  blocksPerson(x: number, z: number, radius: number, ignore?: Box): boolean {
    if (Math.abs(x) > 38 - radius || z < -13 + radius || z > 28 - radius) return true;
    for (const box of this.obstacles) {
      if (box.enabled && overlapsCircle(box, x, z, radius)) return true;
    }
    for (const box of this.vehicles) {
      if (box.enabled && box !== ignore && overlapsCircle(box, x, z, radius)) return true;
    }
    return false;
  }

  blocksVehicle(candidate: Box, ownBox: Box): boolean {
    return this.vehicleContact(candidate, ownBox) !== null;
  }

  vehicleContact(candidate: Box, ownBox: Box): Box | 'boundary' | null {
    if (Math.abs(candidate.x) > 43 || candidate.z < -13 || candidate.z > 25.7) return 'boundary';
    for (const box of this.obstacles) {
      if (box.enabled && overlapsBox(candidate, box)) return box;
    }
    for (const box of this.vehicles) {
      if (box.enabled && box !== ownBox && overlapsBox(candidate, box)) return box;
    }
    return null;
  }

  // Slab clipping follows the Mafia prototype's chase-camera ray, using local obstacle axes.
  cameraFraction(from: Point3, to: Point3, margin = 0.24): number {
    let earliest = 1;
    for (const box of this.obstacles) {
      if (!box.enabled) continue;
      const fx = from.x - box.x;
      const fz = from.z - box.z;
      const tx = to.x - box.x;
      const tz = to.z - box.z;
      const x0 = fx * box.cos - fz * box.sin;
      const z0 = fx * box.sin + fz * box.cos;
      const dx = tx * box.cos - tz * box.sin - x0;
      const dz = tx * box.sin + tz * box.cos - z0;
      const dy = to.y - from.y;
      const wx = box.halfWidth + margin;
      const wz = box.halfLength + margin;
      const lowY = box.bottom - margin;
      const highY = box.top + margin;
      if ((Math.abs(dx) < 0.00001 && Math.abs(x0) > wx)
        || (Math.abs(dz) < 0.00001 && Math.abs(z0) > wz)
        || (Math.abs(dy) < 0.00001 && (from.y < lowY || from.y > highY))) continue;
      const ax = Math.abs(dx) > 0.00001 ? (-wx - x0) / dx : -Infinity;
      const bx = Math.abs(dx) > 0.00001 ? (wx - x0) / dx : Infinity;
      const az = Math.abs(dz) > 0.00001 ? (-wz - z0) / dz : -Infinity;
      const bz = Math.abs(dz) > 0.00001 ? (wz - z0) / dz : Infinity;
      const ay = Math.abs(dy) > 0.00001 ? (lowY - from.y) / dy : -Infinity;
      const by = Math.abs(dy) > 0.00001 ? (highY - from.y) / dy : Infinity;
      const entry = Math.max(Math.min(ax, bx), Math.min(az, bz), Math.min(ay, by));
      const exit = Math.min(Math.max(ax, bx), Math.max(az, bz), Math.max(ay, by), 1);
      if (entry > 0 && entry <= exit) earliest = Math.min(earliest, Math.max(0.04, entry - 0.035));
    }
    return earliest;
  }
}
