import { layout } from '../config.ts';
import { angleDelta, clamp, createBox, overlapsCircle, setBoxPose, type Footprint } from '../math.ts';

interface Point { x: number; z: number }
export interface RoutePose extends Point { yaw: number }
export interface RouteSample extends RoutePose { distance: number }

export class Route {
  private readonly samples: RouteSample[];

  constructor({ x, z, yaw }: RoutePose, samples?: RouteSample[]) {
    this.samples = samples ?? [{ x, z, yaw, distance: 0 }];
  }

  checkpoint(): RouteSample[] { return this.samples; }

  get length(): number { return this.samples[this.samples.length - 1].distance; }

  line(x: number, z: number): this {
    const from = this.samples[this.samples.length - 1];
    this.push(x, z, Math.atan2(from.x - x, from.z - z));
    return this;
  }

  curve(a: Point, b: Point, end: Point): this {
    const from = this.samples[this.samples.length - 1];
    for (let index = 1; index <= 32; index++) {
      const t = index / 32;
      const u = 1 - t;
      const x = u ** 3 * from.x + 3 * u * u * t * a.x + 3 * u * t * t * b.x + t ** 3 * end.x;
      const z = u ** 3 * from.z + 3 * u * u * t * a.z + 3 * u * t * t * b.z + t ** 3 * end.z;
      const dx = u * u * (a.x - from.x) + 2 * u * t * (b.x - a.x) + t * t * (end.x - b.x);
      const dz = u * u * (a.z - from.z) + 2 * u * t * (b.z - a.z) + t * t * (end.z - b.z);
      this.push(x, z, Math.atan2(-dx, -dz));
    }
    return this;
  }

  sample(distance: number, target: RoutePose): void {
    let low = 0;
    let high = this.samples.length - 1;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (this.samples[middle].distance < distance) low = middle;
      else high = middle;
    }
    const from = this.samples[low];
    const to = this.samples[high];
    const fraction = to.distance === from.distance ? 0 : clamp((distance - from.distance) / (to.distance - from.distance), 0, 1);
    target.x = from.x + (to.x - from.x) * fraction;
    target.z = from.z + (to.z - from.z) * fraction;
    target.yaw = from.yaw + angleDelta(from.yaw, to.yaw) * fraction;
  }

  passesNear(vehicle: Footprint, x: number, z: number, radius: number): boolean {
    const body = createBox(0, 0, vehicle.halfWidth, vehicle.halfLength);
    const pose = { x: 0, z: 0, yaw: 0 };
    // Allow a margin for the motion between sweep samples.
    for (let distance = 0; distance <= this.length; distance += 0.12) {
      this.sample(distance, pose);
      setBoxPose(body, pose.x, pose.z, pose.yaw);
      if (overlapsCircle(body, x, z, radius + 0.06)) return true;
    }
    return false;
  }

  private push(x: number, z: number, yaw: number): void {
    const last = this.samples[this.samples.length - 1];
    this.samples.push({ x, z, yaw, distance: last.distance + Math.hypot(x - last.x, z - last.z) });
  }
}

export function arrivalRoute(): Route {
  const { entry, intake, road } = layout;
  return new Route({ x: 32, z: road.nearLane, yaw: Math.PI / 2 })
    .line(13.55, road.nearLane)
    .curve({ x: 10.48, z: road.nearLane }, { x: entry.x, z: 17.23 }, { x: entry.x, z: 14.15 })
    .line(intake.x, intake.z);
}

export function departureRoute(start: RoutePose): Route {
  const { exit: { x: lane }, road } = layout;
  const forwardX = -Math.sin(start.yaw);
  const forwardZ = -Math.cos(start.yaw);
  const route = new Route(start);
  if (forwardZ < 0) {
    // Leave the driver's door clear before looping through the west aisle toward the exit.
    route.line(start.x + forwardX * 2.2, start.z + forwardZ * 2.2)
      .curve({ x: start.x + forwardX * 3.85, z: start.z + forwardZ * 3.85 }, { x: -3.05, z: 1.15 }, { x: -5.2, z: 1.15 })
      .curve({ x: -7.35, z: 1.15 }, { x: -9.15, z: 2.85 }, { x: -9.15, z: 5.0 })
      .curve({ x: -9.15, z: 7.15 }, { x: -7.4, z: 8.85 }, { x: -5.2, z: 8.85 })
      .curve({ x: -2.9, z: 8.85 }, { x: lane, z: 10.25 }, { x: lane, z: 12.45 });
  } else {
    route.curve({ x: start.x + forwardX * 2.9, z: start.z + forwardZ * 2.9 }, { x: lane, z: 10.75 }, { x: lane, z: 12.45 });
  }
  return route.line(lane, 18.2)
    .curve({ x: lane, z: 21.15 }, { x: lane + 2.45, z: road.farLane }, { x: lane + 5.35, z: road.farLane })
    .line(40, road.farLane);
}
