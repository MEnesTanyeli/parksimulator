import { gameConfig, layout, type VehicleSpec } from '../config.ts';
import { angleDelta, approach, overlapsCircle, type Box } from '../math.ts';
import { fitInBay, parkingQuality, type Fit, type ParkingBay, type ParkingManager } from '../parking/ParkingManager.ts';
import type { PlayerController } from '../player/PlayerController.ts';
import type { VehicleController } from '../vehicles/VehicleController.ts';
import type { VehicleManager } from '../vehicles/VehicleManager.ts';
import { valetPath, type ValetPoint } from '../vehicles/ValetPath.ts';
import { acceptsArrivals } from '../world/ShiftClock.ts';
import type { EconomyManager, LedgerEntry } from './EconomyManager.ts';
import { arrivalRoute, departureRoute, Route, type RoutePose, type RouteSample } from './Route.ts';
import { damageAt, makeComplaint, type Service } from './ServiceRules.ts';

export type JobPhase = 'arriving' | 'dropoff' | 'parking' | 'parked' | 'pickup' | 'dispute' | 'departing';

export interface CustomerJob {
  readonly id: number;
  readonly vehicle: VehicleController;
  phase: JobPhase;
  bay: ParkingBay | null;
  readyAt: number;
  waitSince: number;
  service: Service;
  entryLogged: boolean;
  seed: number;
  candidate?: ParkingBay;
  fit?: Fit;
  heldFor: number;
  route?: Route;
  routeDistance: number;
}

interface SavedJob {
  id: number;
  vehicle: number;
  pose: RoutePose;
  phase: JobPhase;
  bay: number | null;
  occupied: boolean;
  readyAt: number;
  waitSince: number;
  service: Service;
  entryLogged: boolean;
  seed: number;
  route?: RouteSample[];
  routeDistance: number;
}
export interface ShiftCheckpoint {
  clock: number;
  nextArrival: number;
  current: number | null;
  jobs: SavedJob[];
}

export type CustomerEvent =
  | { type: 'arrived'; vehicle: VehicleController }
  | { type: 'parked'; bay: number; quality: number }
  | { type: 'pickup'; bay: number; vehicle: VehicleController }
  | { type: 'paid'; receipt: LedgerEntry; level: number }
  | { type: 'lost' }
  | { type: 'complaint' };

export class CustomerManager {
  readonly jobs: CustomerJob[] = [];
  current: CustomerJob | null = null;
  clock = 0;
  private nextArrival: number = gameConfig.progression.firstArrival;
  private pendingVehicle?: number;
  private nextSave = 2;
  private readonly desiredPose: RoutePose = { x: 0, z: 0, yaw: 0 };
  private readonly incoming = arrivalRoute();
  private assistantTask?: { job: CustomerJob; bay?: ParkingBay; path: ValetPoint[]; index: number; blockedFor: number };
  private lastAssistantAttempt = '';

  constructor(
    private readonly vehicles: VehicleManager,
    private readonly parking: ParkingManager,
    private readonly economy: EconomyManager,
    private readonly notify: (event: CustomerEvent) => void,
    private readonly random = Math.random,
  ) {}

  get accepting(): boolean { return acceptsArrivals(this.clock, this.economy.owns('lighting')); }
  get hasComplaint(): boolean { return this.current?.phase === 'dispute'; }
  get drained(): boolean { return !this.accepting && this.jobs.length === 0; }
  get waiting(): number {
    return this.jobs.filter(job => job.phase === 'dropoff' || job.phase === 'pickup' || job.phase === 'dispute').length;
  }
  get assistantBusy(): boolean { return !!this.assistantTask; }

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

  wait(job: CustomerJob): { elapsed: number; limit: number } | undefined {
    if (this.economy.level < 3 || (job.phase !== 'dropoff' && job.phase !== 'pickup')) return;
    const patience = gameConfig.service.patience[job.service.patience];
    return { elapsed: this.clock - job.waitSince, limit: patience[job.phase === 'dropoff' ? 0 : 1] };
  }

  canDrive(vehicle: VehicleController): boolean {
    const job = this.current;
    return job?.vehicle === vehicle && this.assistantTask?.job !== job
      && (job.phase === 'parking' || job.phase === 'pickup');
  }

  canEnter(vehicle: VehicleController): boolean {
    return this.canDrive(vehicle) || (this.current?.vehicle === vehicle && this.current.phase === 'dropoff');
  }

  enter(vehicle: VehicleController): void {
    const job = this.current;
    if (job?.vehicle !== vehicle || job.phase !== 'dropoff') return;
    job.service.intakeWait = this.clock - job.waitSince;
    job.phase = 'parking';
    this.save();
  }

  canHandoff(vehicle: VehicleController): boolean {
    return this.current?.vehicle === vehicle && this.current.phase === 'pickup' && fitInBay(vehicle, layout.returnBay) === 'aligned';
  }

  handoff(vehicle: VehicleController, departure: Route): void {
    const job = this.current;
    if (!job?.bay || !this.canHandoff(vehicle)) return;
    job.service.returnWait = this.clock - job.waitSince;
    if (!job.service.complaintChecked) {
      job.service.complaintChecked = true;
      if (this.economy.level >= 4) job.service.complaint = makeComplaint(job.service, this.customerRoll(job.seed, 1));
    }
    if (job.service.complaint) {
      job.phase = 'dispute';
      this.save();
      this.notify({ type: 'complaint' });
    } else {
      this.settle(job, departure);
    }
  }

  resolveComplaint(decision: 'pay' | 'reject'): void {
    const job = this.current;
    if (job?.phase !== 'dispute' || !job.service.complaint || job.service.complaint.decision) return;
    job.service.complaint.decision = decision;
    this.settle(job, departureRoute(job.vehicle));
  }

  private settle(job: CustomerJob, route: Route): void {
    this.depart(job, route);
    if (job.bay) this.parking.release(job.id, job.bay);
    const level = this.economy.level;
    let roll = 1;
    const receipt = this.economy.settle(job.id, job.vehicle.spec.category, job.service, () => this.customerRoll(job.seed, ++roll));
    this.save();
    if (receipt) this.notify({ type: 'paid', receipt, level });
  }

  private customerRoll(seed: number, sequence: number): number {
    let value = (seed ^ Math.imul(sequence, 0x9e3779b9)) >>> 0;
    value = Math.imul(value ^ (value >>> 16), 0x21f0aaad);
    value = Math.imul(value ^ (value >>> 15), 0x735a2d97);
    return ((value ^ (value >>> 15)) >>> 0) / 0x100000000;
  }

  impact(vehicle: VehicleController, speed: number, target: Box | 'boundary'): void {
    const area = layout.damageArea;
    if (Math.abs(vehicle.x) > area.halfWidth || vehicle.z < area.north || vehicle.z > area.south) return;
    const jobs = this.jobs.filter(job => job.entryLogged && job.phase !== 'dispute' && job.phase !== 'departing'
      && (job.vehicle === vehicle || job.vehicle.box === target));
    for (const job of jobs) {
      const damage = damageAt(speed, job.vehicle.spec.category, this.clock, this.economy.owns('camera'));
      if (damage) job.service.impacts.push(damage);
    }
    if (speed >= gameConfig.service.damage[0][0] && jobs.length) this.save();
  }

  update(dt: number, player: PlayerController | null, driven: VehicleController | null): void {
    this.clock += dt;
    if (!this.current) this.pickNext(driven);
    const job = this.current;
    this.updateAssistant(job, dt, player, driven);
    if (job?.route) {
      this.moveCustomer(job, dt, player);
    } else if (job?.phase === 'parking') {
      this.checkPark(job, dt);
    } else if (job?.phase === 'pickup' && job.bay) {
      this.parking.releaseWhenClear(job.id, job.vehicle, job.bay);
    } else if (job?.phase === 'dropoff') {
      const wait = this.wait(job);
      if (wait && wait.elapsed >= wait.limit) {
        this.economy.lose(job.id);
        this.depart(job, departureRoute(job.vehicle));
        this.save();
        this.notify({ type: 'lost' });
      }
    }
    if (this.clock >= this.nextSave) this.save();
  }

  private updateAssistant(job: CustomerJob | null, dt: number, player: PlayerController | null, driven: VehicleController | null): void {
    if (this.assistantTask && (this.assistantTask.job !== job || !this.economy.assistant)) this.releaseAssistant();
    if (!job || driven || !this.economy.assistant) return;
    if (!this.assistantTask && (job.phase === 'dropoff' || job.phase === 'pickup')
      && this.clock - job.waitSince >= gameConfig.service.assistantWait) {
      const key = job.id + ':' + job.phase;
      if (this.lastAssistantAttempt === key) return;
      this.lastAssistantAttempt = key;
      this.assignAssistant(job, player);
    }
    const task = this.assistantTask;
    if (!task) return;
    const { vehicle } = job;
    const point = task.path[task.index];
    if (!point) {
      vehicle.stop();
      if (this.canHandoff(vehicle)) this.handoff(vehicle, departureRoute(vehicle));
      else if (job.phase === 'parking' && task.bay && fitInBay(vehicle, task.bay) === 'aligned') return;
      this.releaseAssistant();
      return;
    }
    const remaining = Math.hypot(point.x - vehicle.x, point.z - vehicle.z);
    const fraction = Math.min(1, gameConfig.service.assistantSpeed * dt / Math.max(0.0001, remaining));
    const turn = angleDelta(vehicle.yaw, point.yaw);
    const moved = vehicle.follow(vehicle.x + (point.x - vehicle.x) * fraction, vehicle.z + (point.z - vehicle.z) * fraction,
      vehicle.yaw + turn * fraction, gameConfig.service.assistantSpeed * point.direction,
      turn / Math.max(0.001, remaining) * point.direction, dt, player);
    if (moved) {
      task.blockedFor = 0;
      if (fraction === 1) task.index++;
    } else {
      task.blockedFor += dt;
      if (task.blockedFor >= 6) this.releaseAssistant();
    }
  }

  private assignAssistant(job: CustomerJob, player: PlayerController | null): void {
    const { vehicle } = job;
    const blocked = (probe: Box) => vehicle.blocksPath(probe)
      || (!!player && overlapsCircle(probe, player.x, player.z, player.radius + 0.06));
    const plan = (goal: typeof layout.returnBay | ParkingBay, yaw: number) =>
      valetPath(vehicle, goal, yaw, vehicle.spec, blocked, layout.assistantDrivingArea);
    if (job.phase === 'pickup') {
      const path = plan(layout.returnBay, Math.PI);
      if (path) this.assistantTask = { job, path, index: 1, blockedFor: 0 };
      return;
    }
    const bays = this.parking.bays.filter(bay => bay.state === 'empty' && bay.reserved === null)
      .sort((a, b) => Math.abs(a.x - vehicle.x) - Math.abs(b.x - vehicle.x));
    for (const bay of bays) {
      const path = plan(bay, 0) ?? plan(bay, Math.PI);
      if (!path) continue;
      this.enter(vehicle);
      bay.reserved = job.id;
      this.assistantTask = { job, bay, path, index: 1, blockedFor: 0 };
      return;
    }
  }

  private releaseAssistant(): void {
    const task = this.assistantTask;
    if (!task) return;
    if (task.bay?.reserved === task.job.id) task.bay.reserved = null;
    if (task.job.phase !== 'departing') task.job.vehicle.stop();
    this.assistantTask = undefined;
  }

  private pickNext(driven: VehicleController | null): void {
    const waiting = this.jobs.find(job => job.phase === 'parked' && job.vehicle !== driven && job.readyAt <= this.clock);
    if (waiting?.bay) {
      waiting.phase = 'pickup';
      waiting.waitSince = this.clock;
      waiting.fit = undefined;
      this.current = waiting;
      this.save();
      this.notify({ type: 'pickup', bay: waiting.bay.id, vehicle: waiting.vehicle });
      return;
    }
    if (!this.accepting || this.clock < this.nextArrival || !this.parking.hasFreeBay
      || this.waiting >= gameConfig.progression.maxWaiting) return;

    const level = this.economy.level;
    const fits = (spec: VehicleSpec) => this.parking.fitsEmptyBay(spec)
      && [layout.intake, layout.returnBay].every(area => spec.halfWidth <= area.halfWidth && spec.halfLength <= area.halfLength);
    let vehicle: VehicleController | undefined;
    if (this.pendingVehicle !== undefined) {
      const prepared = this.vehicles.get(this.pendingVehicle);
      if (!prepared) return;
      this.pendingVehicle = undefined;
      if (this.vehicles.isEnabled(prepared) && !prepared.active && fits(prepared.spec)) vehicle = prepared;
    }
    if (!vehicle) {
      const large = this.random() < gameConfig.progression.largeChance[level - 1];
      const variant = this.random();
      const primary = large ? 'large' : 'car';
      const secondary = large ? 'car' : 'large';
      const id = this.vehicles.available(primary, variant, fits) ?? this.vehicles.available(secondary, variant, fits);
      if (id === undefined) return;
      vehicle = this.vehicles.get(id);
      if (!vehicle) {
        this.pendingVehicle = id;
        void this.vehicles.load(id).catch(error => {
          console.error(`Müşteri aracı hazırlanamadı (${id}).`, error);
          if (this.pendingVehicle === id) this.pendingVehicle = undefined;
        });
        return;
      }
    }
    this.incoming.sample(0, this.desiredPose);
    vehicle.activate(this.desiredPose.x, this.desiredPose.z, this.desiredPose.yaw);
    this.current = {
      id: this.economy.allocateCustomer(), vehicle, phase: 'arriving', bay: null,
      readyAt: 0, waitSince: 0, heldFor: 0, route: this.incoming, routeDistance: 0, entryLogged: false,
      seed: Math.floor(this.random() * 0x100000000),
      service: { patience: Math.floor(this.random() * gameConfig.service.patience.length), intakeWait: 0, returnWait: 0,
        quality: 0, entryDamage: this.random() < gameConfig.service.existingDamageChance ? 'light' : null,
        entryRecorded: false, impacts: [], complaintChecked: false },
    };
    this.jobs.push(this.current);
    const [min, max] = gameConfig.progression.intervals[level - 1];
    this.nextArrival = this.clock + min + this.random() * (max - min);
    this.save();
  }

  private depart(job: CustomerJob, route: Route): void {
    job.phase = 'departing';
    job.route = route;
    job.routeDistance = 0;
  }

  private moveCustomer(job: CustomerJob, dt: number, player: PlayerController | null): void {
    const route = job.route!;
    const remaining = route.length - job.routeDistance;
    const parkingZone = Math.abs(job.vehicle.x) < 14.5 && job.vehicle.z < 20.5;
    const targetSpeed = Math.min(parkingZone ? 4.2 : 7.9, Math.sqrt(7.0 * remaining));
    const speed = approach(job.vehicle.speed, targetSpeed, 3.6 * dt);
    const distance = Math.min(route.length, job.routeDistance + Math.max(0.10, speed) * dt);
    route.sample(distance, this.desiredPose);
    const { x, z, yaw } = this.desiredPose;
    const yawPerMetre = angleDelta(job.vehicle.yaw, yaw) / Math.max(0.002, distance - job.routeDistance);
    if (!job.vehicle.follow(x, z, yaw, speed, yawPerMetre, dt, player)) return;
    job.routeDistance = distance;
    if (job.phase === 'arriving' && !job.entryLogged && z <= layout.entry.z) {
      job.entryLogged = true;
      job.service.entryRecorded = this.economy.owns('camera');
      this.save();
    }
    if (distance < route.length) return;
    job.vehicle.stop();
    job.route = undefined;
    const arrived = job.phase === 'arriving';
    if (arrived) {
      job.phase = 'dropoff';
      job.waitSince = this.clock;
    } else {
      job.vehicle.deactivate();
      this.jobs.splice(this.jobs.indexOf(job), 1);
      this.current = null;
    }
    this.save();
    if (arrived) this.notify({ type: 'arrived', vehicle: job.vehicle });
  }

  private checkPark(job: CustomerJob, dt: number): void {
    const bay = this.parking.nearest(job.vehicle, job.id);
    const fit = bay ? fitInBay(job.vehicle, bay) : undefined;
    if (job.candidate !== bay || fit !== 'aligned') job.heldFor = 0;
    job.candidate = bay;
    job.fit = fit;
    if (fit !== 'aligned' || !bay) return;
    job.heldFor += dt;
    if (job.heldFor < gameConfig.parkingHold || !this.parking.park(job.id, job.vehicle, bay)) return;

    job.service.quality = parkingQuality(job.vehicle, bay);
    job.vehicle.stop();
    job.bay = bay;
    job.phase = 'parked';
    const delays = gameConfig.pickupDelays;
    job.readyAt = this.clock + delays[(job.id - 1) % delays.length];
    this.releaseAssistant();
    this.current = null;
    this.save();
    this.notify({ type: 'parked', bay: bay.id, quality: job.service.quality });
  }

  save(): void {
    const jobs = this.jobs.map(({ id, vehicle, phase, bay, readyAt, waitSince, service, seed, entryLogged, route, routeDistance }) => ({
      id, vehicle: vehicle.id, phase, bay: bay?.id ?? null, occupied: bay?.customer === id, readyAt, waitSince,
      service, seed, entryLogged, route: route?.checkpoint(), routeDistance, pose: { x: vehicle.x, z: vehicle.z, yaw: vehicle.yaw },
    }));
    this.economy.checkpoint({ clock: this.clock, nextArrival: this.nextArrival, current: this.current?.id ?? null, jobs });
    this.nextSave = this.clock + 2;
  }

  restore(): void {
    const saved = this.economy.active;
    if (!saved) return;
    this.clock = saved.clock;
    this.nextArrival = saved.nextArrival;
    for (const entry of saved.jobs) {
      const vehicle = this.vehicles.get(entry.vehicle);
      if (!vehicle) continue;
      const bay = this.parking.bays.find(slot => slot.id === entry.bay) ?? null;
      vehicle.activate(entry.pose.x, entry.pose.z, entry.pose.yaw);
      if (bay && entry.occupied) this.parking.restore(entry.id, bay);
      const route = entry.route?.length ? new Route(entry.pose, entry.route) : undefined;
      this.jobs.push({ ...entry, vehicle, bay, route, heldFor: 0 });
    }
    this.current = this.jobs.find(job => job.id === saved.current) ?? null;
  }

  newShift(): void {
    this.economy.nextShift();
    this.pendingVehicle = undefined;
    this.clock = 0;
    this.nextArrival = gameConfig.progression.firstArrival;
    this.save();
  }
}
