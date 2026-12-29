import { vehicleClasses, type VehicleSpec } from '../config.ts';
import type { RoutePose } from '../customers/Route.ts';
import { angleDelta, createBox, setBoxPose, type Box, type Footprint } from '../math.ts';

export interface ValetPoint extends RoutePose { direction: number }
interface Node extends ValetPoint {
  cost: number;
  priority: number;
  previous?: Node;
  steering: number;
}

// Bicycle model search, including reverse gear. Every motion is swept against the actual car footprint.
export function valetPath(start: RoutePose, goal: Footprint, yaw: number, spec: VehicleSpec,
  blocked: (probe: Box) => boolean, bounds: { west: number; east: number; north: number; south: number }): ValetPoint[] | null {
  const step = 0.72;
  const subdivision = 4;
  const maxSteer = vehicleClasses[spec.category].steering;
  const searchLimit = 11000 * Math.ceil(spec.wheelbase / 3);
  const probe = createBox(0, 0, spec.halfWidth + 0.035, spec.halfLength + 0.035);
  const open: Node[] = [];
  const best = new Map<number, number>();
  const heuristic = (pose: RoutePose) => Math.hypot(goal.x - pose.x, goal.z - pose.z)
    + Math.abs(angleDelta(pose.yaw, yaw)) * 1.8;
  const advance = (pose: RoutePose, distance: number, steering: number): RoutePose => {
    const turn = distance * Math.tan(steering) / spec.wheelbase;
    return { x: pose.x - Math.sin(pose.yaw + turn / 2) * distance,
      z: pose.z - Math.cos(pose.yaw + turn / 2) * distance, yaw: pose.yaw + turn };
  };
  const enqueue = (node: Node) => {
    let index = open.length;
    open.push(node);
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (open[parent].priority <= node.priority) break;
      open[index] = open[parent];
      index = parent;
    }
    open[index] = node;
  };
  const dequeue = () => {
    const first = open[0];
    const last = open.pop()!;
    if (!open.length) return first;
    let index = 0;
    while (index * 2 + 1 < open.length) {
      let child = index * 2 + 1;
      if (child + 1 < open.length && open[child + 1].priority < open[child].priority) child++;
      if (last.priority <= open[child].priority) break;
      open[index] = open[child];
      index = child;
    }
    open[index] = last;
    return first;
  };

  enqueue({ x: start.x, z: start.z, yaw: start.yaw, direction: 0, cost: 0, priority: heuristic(start), steering: 0 });
  for (let searched = 0; open.length && searched < searchLimit; searched++) {
    const node = dequeue();
    if (Math.abs(goal.x - node.x) < 0.28 && Math.abs(goal.z - node.z) < 0.36
      && Math.abs(angleDelta(node.yaw, yaw)) < 0.12) {
      const segments: Node[] = [];
      for (let end: Node | undefined = node; end?.previous; end = end.previous) segments.push(end);
      const path: ValetPoint[] = [{ x: start.x, z: start.z, yaw: start.yaw, direction: 0 }];
      for (const segment of segments.reverse()) {
        for (let i = 1; i <= subdivision; i++) {
          path.push({ ...advance(segment.previous!, segment.direction * step * i / subdivision, segment.steering),
            direction: segment.direction });
        }
      }
      return path;
    }
    for (const direction of [1, -1]) {
      for (const steering of [0, -maxSteer, maxSteer, -maxSteer / 2, maxSteer / 2]) {
        const pose = advance(node, step * direction, steering);
        if (pose.x < bounds.west || pose.x > bounds.east || pose.z < bounds.north || pose.z > bounds.south) continue;
        const heading = Math.round(angleDelta(0, pose.yaw) * 10) + 32;
        const key = ((Math.round((pose.x + 20) * 2.4) * 96 + Math.round((pose.z + 14) * 2.4)) * 66 + heading) * 2 + (direction > 0 ? 1 : 0);
        const cost = node.cost + step + (direction < 0 ? 0.12 : 0)
          + (node.direction && direction !== node.direction ? 1.55 : 0) + Math.abs(steering) * 0.13;
        if ((best.get(key) ?? Infinity) <= cost) continue;
        let clear = true;
        for (let i = 1; i <= subdivision; i++) {
          const sample = advance(node, direction * step * i / subdivision, steering);
          setBoxPose(probe, sample.x, sample.z, sample.yaw);
          if (blocked(probe)) { clear = false; break; }
        }
        if (!clear) continue;
        best.set(key, cost);
        enqueue({ ...pose, direction, cost, priority: cost + 2.25 * heuristic(pose), previous: node, steering });
      }
    }
  }
  return null;
}
