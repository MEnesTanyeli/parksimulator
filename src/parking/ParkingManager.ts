import { gameConfig, layout } from '../config.ts';
import { clamp, createBox, overlapsBox, type Box, type Footprint } from '../math.ts';

export type BayState = 'empty' | 'occupied';
export type Fit = 'aligned' | 'angle' | 'outside' | 'moving';

export interface ParkingBay extends Footprint {
  readonly id: number;
  readonly box: Box;
  state: BayState;
  customer: number | null;
  reserved: number | null;
}

export interface ParkingVehicle {
  readonly box: Box;
  readonly speed: number;
}

export function fitInBay(vehicle: ParkingVehicle, bay: Footprint): Fit {
  const { x, z, sin, cos, halfWidth, halfLength } = vehicle.box;
  const envelopeX = halfWidth * Math.abs(cos) + halfLength * Math.abs(sin);
  const envelopeZ = halfWidth * Math.abs(sin) + halfLength * Math.abs(cos);
  if (Math.abs(cos) < Math.cos(gameConfig.parkingAngle)) return 'angle';
  if (Math.abs(x - bay.x) + envelopeX > bay.halfWidth + 0.04
    || Math.abs(z - bay.z) + envelopeZ > bay.halfLength + 0.04) return 'outside';
  return Math.abs(vehicle.speed) <= gameConfig.stoppedSpeed ? 'aligned' : 'moving';
}

export function parkingQuality(vehicle: ParkingVehicle, bay: Footprint): number {
  if (fitInBay(vehicle, bay) !== 'aligned') return 0;
  const { x, z, cos, halfWidth, halfLength } = vehicle.box;
  const offsetX = Math.abs(x - bay.x) / Math.max(0.04, bay.halfWidth - halfWidth);
  const offsetZ = Math.abs(z - bay.z) / Math.max(0.04, bay.halfLength - halfLength);
  const angle = Math.acos(clamp(Math.abs(cos), 0, 1)) / gameConfig.parkingAngle;
  const movement = Math.abs(vehicle.speed) / gameConfig.stoppedSpeed;
  return Math.round(clamp(100 - 23 * offsetX - 23 * offsetZ - 28 * angle - 6 * movement, 0, 100));
}

export class ParkingManager {
  readonly bays: ParkingBay[] = layout.bays.map(bay => ({
    ...bay, box: createBox(bay.x, bay.z, bay.halfWidth, bay.halfLength), state: 'empty', customer: null, reserved: null,
  }));

  get occupied(): number {
    let total = 0;
    for (const bay of this.bays) if (bay.state === 'occupied') total++;
    return total;
  }

  get hasFreeBay(): boolean {
    return this.bays.some(bay => bay.state === 'empty' && bay.reserved === null);
  }

  fitsEmptyBay(vehicle: ParkingVehicle): boolean {
    const { halfWidth, halfLength } = vehicle.box;
    return this.bays.some(bay => bay.state === 'empty' && bay.reserved === null && halfWidth <= bay.halfWidth && halfLength <= bay.halfLength);
  }

  nearest(vehicle: ParkingVehicle, customer?: number): ParkingBay | undefined {
    const { x, z } = vehicle.box;
    let closest: ParkingBay | undefined;
    let distance = 2.65 ** 2;
    for (const bay of this.bays) {
      if (bay.state !== 'empty' || (bay.reserved !== null && bay.reserved !== customer)) continue;
      const squared = (x - bay.x) ** 2 + (z - bay.z) ** 2;
      if (squared < distance) {
        closest = bay;
        distance = squared;
      }
    }
    return closest;
  }

  park(customer: number, vehicle: ParkingVehicle, bay: ParkingBay): boolean {
    if (bay.state !== 'empty' || (bay.reserved !== null && bay.reserved !== customer)
      || this.bays.some(previous => previous.customer === customer)
      || fitInBay(vehicle, bay) !== 'aligned') return false;
    bay.customer = customer;
    bay.reserved = null;
    bay.state = 'occupied';
    return true;
  }

  release(customer: number, bay: ParkingBay): void {
    if (bay.customer !== customer) return;
    bay.customer = null;
    bay.state = 'empty';
  }

  restore(customer: number, bay: ParkingBay): void {
    bay.customer = customer;
    bay.state = 'occupied';
  }

  releaseWhenClear(customer: number, vehicle: ParkingVehicle, bay: ParkingBay): void {
    if (bay.customer === customer && !overlapsBox(vehicle.box, bay.box)) this.release(customer, bay);
  }
}
