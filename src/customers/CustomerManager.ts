import { gameConfig, layout } from '../config.ts';
import { angleDelta, approach } from '../math.ts';
import { fitInBay, type Fit, type ParkingBay, type ParkingManager } from '../parking/ParkingManager.ts';
import type { PlayerController } from '../player/PlayerController.ts';
import type { VehicleController } from '../vehicles/VehicleController.ts';
import type { VehicleManager } from '../vehicles/VehicleManager.ts';
import type { EconomyManager } from './EconomyManager.ts';
import { arrivalRoute, type Route, type RoutePose } from './Route.ts';

export type JobPhase = 'arriving' | 'dropoff' | 'parking' | 'parked' | 'pickup' | 'departing';

export interface CustomerJob {
  readonly id: number;
  readonly vehicle: VehicleController;
  phase: JobPhase;
  bay: ParkingBay | null;
  readyAt: number;
  candidate?: ParkingBay;
  fit?: Fit;
  heldFor: number;
  route?: Route;
  routeDistance: number;
}

export type CustomerEvent =
  | { type: 'parked'; bay: number }
  | { type: 'pickup'; bay: number; vehicle: VehicleController }
  | { type: 'paid'; amount: number };

export class CustomerManager {
  readonly jobs: CustomerJob[] = [];
  current: CustomerJob | null = null;
  clock = 0;
  private nextArrival = 0.28;
  private nextId = 1;
  private readonly desiredPose: RoutePose = { x: 0, z: 0, yaw: 0 };
  private readonly incoming = arrivalRoute();

  constructor(
    private readonly vehicles: VehicleManager,
    private readonly parking: ParkingManager,
    private readonly economy: EconomyManager,
    private readonly notify: (event: CustomerEvent) => void,
  ) {}

  get entryRequested(): boolean {
    const job = this.current;
    return !!job && job.phase === 'arriving'
      && Math.abs(job.vehicle.z - layout.entry.z) < 5.4 && Math.abs(job.vehicle.x - layout.entry.x) < 4.6;
  }

  get exitRequested(): boolean {
    const job = this.current;
    return !!job && job.phase === 'departing' && job.vehicle.box.cos < -0.06
      && Math.abs(job.vehicle.z - layout.exit.z) < 5.4 && Math.abs(job.vehicle.x - layout.exit.x) < 4.6;
  }

  canDrive(vehicle: VehicleController): boolean {
    const job = this.current;
    return job?.vehicle === vehicle && (job.phase === 'parking' || job.phase === 'pickup');
  }

  canEnter(vehicle: VehicleController): boolean {
    return this.canDrive(vehicle) || (this.current?.vehicle === vehicle && this.current.phase === 'dropoff');
  }

  enter(vehicle: VehicleController): void {
    if (this.current?.vehicle === vehicle && this.current.phase === 'dropoff') this.current.phase = 'parking';
  }

  canHandoff(vehicle: VehicleController): boolean {
    return this.current?.vehicle === vehicle && this.current.phase === 'pickup' && fitInBay(vehicle, layout.returnBay) === 'aligned';
  }

  handoff(vehicle: VehicleController, departure: Route): void {
    const job = this.current;
    if (!job?.bay || !this.canHandoff(vehicle)) return;
    job.phase = 'departing';
    job.route = departure;
    job.routeDistance = 0;
    this.parking.release(job.id, job.bay);
    const amount = this.economy.payDelivery(job.id);
    if (amount > 0) this.notify({ type: 'paid', amount });
  }

  update(dt: number, player: PlayerController | null, driven: VehicleController | null): void {
    this.clock += dt;
    if (!this.current) this.pickNext(driven);
    const job = this.current;
    if (!job) return;

    if (job.route) {
      this.moveCustomer(job, dt, player);
    } else if (job.phase === 'parking') {
      this.checkPark(job, dt);
    } else if (job.phase === 'pickup' && job.bay) {
      this.parking.releaseWhenClear(job.id, job.vehicle, job.bay);
    }
  }

  private pickNext(driven: VehicleController | null): void {
    const waiting = this.jobs.find(job => job.phase === 'parked' && job.vehicle !== driven && job.readyAt <= this.clock);
    if (waiting?.bay) {
      waiting.phase = 'pickup';
      waiting.fit = undefined;
      this.current = waiting;
      this.notify({ type: 'pickup', bay: waiting.bay.id, vehicle: waiting.vehicle });
      return;
    }
    if (this.clock < this.nextArrival || !this.parking.hasFreeBay) return;

    const vehicle = this.vehicles.available(this.nextId - 1);
    if (!vehicle) return;
    this.incoming.sample(0, this.desiredPose);
    vehicle.activate(this.desiredPose.x, this.desiredPose.z, this.desiredPose.yaw);
    this.current = {
      id: this.nextId++, vehicle, phase: 'arriving', bay: null,
      readyAt: 0, heldFor: 0, route: this.incoming, routeDistance: 0,
    };
    this.jobs.push(this.current);
  }

  private moveCustomer(job: CustomerJob, dt: number, player: PlayerController | null): void {
    const route = job.route!;
    const remaining = route.length - job.routeDistance;
    const parkingZone = Math.abs(job.vehicle.x) < 14.5 && job.vehicle.z < 20.5;
    const targetSpeed = Math.min(parkingZone ? 4.2 : 7.9, Math.sqrt(7.0 * remaining));
    const speed = approach(job.vehicle.speed, targetSpeed, 3.6 * dt);
    // A small minimum closes the last centimetres without asymptotically approaching the stop.
    const distance = Math.min(route.length, job.routeDistance + Math.max(0.10, speed) * dt);
    this.desiredPose.yaw = job.vehicle.yaw;
    route.sample(distance, this.desiredPose);
    const { x, z, yaw } = this.desiredPose;
    const yawPerMetre = angleDelta(job.vehicle.yaw, yaw) / Math.max(0.002, distance - job.routeDistance);
    if (!job.vehicle.follow(x, z, yaw, speed, yawPerMetre, dt, player)) return;
    job.routeDistance = distance;
    if (distance < route.length) return;
    job.vehicle.stop();
    job.route = undefined;
    if (job.phase === 'arriving') {
      job.phase = 'dropoff';
    } else {
      job.vehicle.deactivate();
      this.jobs.splice(this.jobs.indexOf(job), 1);
      this.current = null;
      this.nextArrival = this.clock + gameConfig.customerInterval;
    }
  }

  private checkPark(job: CustomerJob, dt: number): void {
    const bay = this.parking.nearest(job.vehicle);
    const fit = bay ? fitInBay(job.vehicle, bay) : undefined;
    if (job.candidate !== bay || fit !== 'aligned') job.heldFor = 0;
    job.candidate = bay;
    job.fit = fit;
    if (fit !== 'aligned' || !bay) return;
    job.heldFor += dt;
    if (job.heldFor < gameConfig.parkingHold || !this.parking.park(job.id, job.vehicle, bay)) return;

    job.vehicle.stop();
    job.bay = bay;
    job.phase = 'parked';
    const delays = gameConfig.pickupDelays;
    job.readyAt = this.clock + delays[(job.id - 1) % delays.length];
    this.current = null;
    // The first customer teaches all three actions before the intake queue can overlap it.
    this.nextArrival = job.id === 1 ? job.readyAt + 0.5 : this.clock + gameConfig.customerInterval;
    this.notify({ type: 'parked', bay: bay.id });
  }
}
