import { layout } from '../config.ts';
import { angleDelta, clamp } from '../math.ts';

interface Point { x: number; z: number }
export interface RoutePose extends Point { yaw: number }
interface Sample extends RoutePose { distance: number }

export class Route {
  private readonly samples: Sample[];

  constructor({ x, z, yaw }: RoutePose) {
    this.samples = [{ x, z, yaw, distance: 0 }];
  }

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
    const fraction = clamp((distance - from.distance) / (to.distance - from.distance), 0, 1);
    target.x = from.x + (to.x - from.x) * fraction;
    target.z = from.z + (to.z - from.z) * fraction;
    target.yaw = from.yaw + angleDelta(from.yaw, to.yaw) * fraction;
  }

  private push(x: number, z: number, yaw: number): void {
    const last = this.samples[this.samples.length - 1];
    this.samples.push({ x, z, yaw, distance: last.distance + Math.hypot(x - last.x, z - last.z) });
  }
}

export function arrivalRoute(): Route {
  const { entry, handoff, road } = layout;
  return new Route({ x: 32, z: road.nearLane, yaw: Math.PI / 2 })
    .line(13.55, road.nearLane)
    .curve({ x: 10.48, z: road.nearLane }, { x: entry.x, z: 17.23 }, { x: entry.x, z: 14.15 })
    .line(handoff.x, handoff.z);
}

export function departureRoute(start: RoutePose): Route {
  const north = Math.cos(start.yaw) >= 0;
  const { entry, exit, road } = layout;
  const lane = north ? exit.x : entry.x;
  const tangent = { x: start.x - Math.sin(start.yaw) * 3.05, z: start.z - Math.cos(start.yaw) * 3.05 };
  const route = new Route(start);
  if (north) {
    route.curve(tangent, { x: 6, z: 1.05 }, { x: 3.5, z: 1.05 })
      .curve({ x: 0.34, z: 1.05 }, { x: lane, z: 3.1 }, { x: lane, z: 6.0 })
      .line(lane, 18.2);
  } else {
    route.curve(tangent, { x: lane, z: 15.25 }, { x: lane, z: 18.2 });
  }
  return route.curve({ x: lane, z: 21.15 }, { x: lane + 2.45, z: road.farLane }, { x: lane + 5.35, z: road.farLane })
    .line(40, road.farLane);
}
