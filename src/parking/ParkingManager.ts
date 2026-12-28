import { gameConfig, layout } from '../config.ts';
import { createBox, overlapsBox, type Box, type Footprint } from '../math.ts';

export type BayState = 'empty' | 'occupied';
export type Fit = 'aligned' | 'angle' | 'outside' | 'moving';

export interface ParkingBay extends Footprint {
  readonly id: number;
  readonly box: Box;
  state: BayState;
  customer: number | null;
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

export class ParkingManager {
  readonly bays: ParkingBay[] = layout.bays.map(bay => ({
    ...bay, box: createBox(bay.x, bay.z, bay.halfWidth, bay.halfLength), state: 'empty', customer: null,
  }));

  get occupied(): number {
    let total = 0;
    for (const bay of this.bays) if (bay.state === 'occupied') total++;
    return total;
  }

  get hasFreeBay(): boolean {
    return this.bays.some(bay => bay.state === 'empty');
  }

  nearest(vehicle: ParkingVehicle): ParkingBay | undefined {
    const { x, z } = vehicle.box;
    let closest: ParkingBay | undefined;
    let distance = 2.65 ** 2;
    for (const bay of this.bays) {
      if (bay.state !== 'empty') continue;
      const squared = (x - bay.x) ** 2 + (z - bay.z) ** 2;
      if (squared < distance) {
        closest = bay;
        distance = squared;
      }
    }
    return closest;
  }

  park(customer: number, vehicle: ParkingVehicle, bay: ParkingBay): boolean {
    if (bay.state !== 'empty' || this.bays.some(previous => previous.customer === customer)
      || fitInBay(vehicle, bay) !== 'aligned') return false;
    bay.customer = customer;
    bay.state = 'occupied';
    return true;
  }

  release(customer: number, bay: ParkingBay): void {
    if (bay.customer !== customer) return;
    bay.customer = null;
    bay.state = 'empty';
  }

  releaseWhenClear(customer: number, vehicle: ParkingVehicle, bay: ParkingBay): void {
    if (bay.customer === customer && !overlapsBox(vehicle.box, bay.box)) this.release(customer, bay);
  }
}
