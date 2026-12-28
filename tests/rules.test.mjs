import assert from 'node:assert/strict';
import test from 'node:test';
import { gameConfig, layout, vehicleSpecs } from '../src/config.ts';
import { EconomyManager } from '../src/customers/EconomyManager.ts';
import { arrivalRoute, departureRoute } from '../src/customers/Route.ts';
import { createBox, overlapsBox, overlapsCircle, setBoxPose } from '../src/math.ts';
import { fitInBay, ParkingManager } from '../src/parking/ParkingManager.ts';
import { CollisionWorld } from '../src/world/CollisionWorld.ts';

test('all three vehicles must fit between the lines and stop parallel to the bay', () => {
  const bay = layout.bays[5];
  for (const { halfWidth, halfLength } of vehicleSpecs) {
    const box = createBox(bay.x, bay.z, halfWidth, halfLength);
    const vehicle = { box, speed: 0 };
    assert.equal(fitInBay(vehicle, bay), 'aligned');
    setBoxPose(box, bay.x, bay.z, Math.PI);
    assert.equal(fitInBay(vehicle, bay), 'aligned');
    vehicle.speed = 0.3;
    assert.equal(fitInBay(vehicle, bay), 'moving');
    vehicle.speed = 0;
    setBoxPose(box, bay.x, bay.z, 0.25);
    assert.equal(fitInBay(vehicle, bay), 'angle');
    setBoxPose(box, bay.x + 1.03, bay.z, 0);
    assert.equal(fitInBay(vehicle, bay), 'outside');
    setBoxPose(box, bay.x, bay.z + 1.4, 0);
    assert.equal(fitInBay(vehicle, bay), 'outside');
  }
});

test('reservations and occupation protect each other, and moving to an empty bay releases the reservation', () => {
  const parking = new ParkingManager();
  const reserved = parking.reserve(11);
  const other = parking.reserve(12);
  const free = parking.bays[3];
  const vehicle = { box: createBox(other.x, other.z, 0.95, 2.2), speed: 0 };
  assert.equal(reserved.state, 'reserved');
  assert.equal(parking.park(11, vehicle, other), false);
  setBoxPose(vehicle.box, free.x, free.z, 0);
  assert.equal(parking.park(11, vehicle, free), true);
  assert.equal(parking.occupied, 1);
  assert.equal(reserved.state, 'empty');
  assert.equal(other.state, 'reserved');
  assert.equal(parking.park(12, vehicle, free), false);
  parking.releaseWhenClear(11, vehicle, free);
  assert.equal(free.state, 'occupied');
  setBoxPose(vehicle.box, free.x, free.z + 6, 0);
  parking.releaseWhenClear(11, vehicle, free);
  assert.equal(free.state, 'empty');
  assert.equal(parking.occupied, 0);
});

test('all six bays can be reserved independently', () => {
  const parking = new ParkingManager();
  const reserved = new Set();
  for (let id = 1; id <= 6; id++) reserved.add(parking.reserve(id).id);
  assert.equal(reserved.size, 6);
  assert.equal(parking.reserve(7), undefined);
});

test('box and player-circle collisions respect rotation and barriers', () => {
  const world = new CollisionWorld();
  const gate = world.addObstacle(8, 13, 4.8, 0.16, 0.77, 0.96);
  const car = createBox(8, 10, 0.95, 2.2);
  world.vehicles.push(car);
  assert.equal(world.blocksPerson(8, 12.91, 0.31), true);
  assert.equal(world.blocksVehicle(createBox(8, 12.2, 0.95, 2.2), car), true);
  gate.enabled = false;
  assert.equal(world.blocksPerson(8, 12.91, 0.31), false);
  const rotated = createBox(8, 12.69, 0.95, 2.2, Math.PI / 2);
  assert.equal(overlapsBox(car, rotated), true);
  assert.equal(overlapsCircle(rotated, 9.9, 12.8, 0.21), true);
  setBoxPose(rotated, 8, 14, Math.PI / 2);
  assert.equal(overlapsBox(car, rotated), false);
});

test('arrival and both delivery orientations have continuous entrances and exits', () => {
  const pose = { x: 0, z: 0, yaw: 0 };
  const arrival = arrivalRoute();
  arrival.sample(arrival.length, pose);
  assert.deepEqual(pose, { x: layout.handoff.x, z: layout.handoff.z, yaw: 0 });
  for (const yaw of [0, Math.PI]) {
    const departure = departureRoute({ get x() { return layout.handoff.x + 0.08; }, get z() { return layout.handoff.z; }, get yaw() { return yaw; } });
    departure.sample(0, pose);
    assert.deepEqual(pose, { x: layout.handoff.x + 0.08, z: layout.handoff.z, yaw });
    assert.ok(Number.isFinite(departure.length));
    departure.sample(departure.length, pose);
    assert.equal(pose.x, 40);
    assert.equal(pose.z, layout.road.farLane);
    pose.z = layout.handoff.z;
  }
});

test('a delivery pays exactly once for each customer ID', () => {
  const economy = new EconomyManager();
  assert.equal(economy.balance, gameConfig.startingMoney);
  assert.equal(economy.payDelivery(1), gameConfig.deliveryReward);
  assert.equal(economy.payDelivery(1), 0);
  assert.equal(economy.payDelivery(2), gameConfig.deliveryReward);
  assert.equal(economy.balance, gameConfig.startingMoney + 2 * gameConfig.deliveryReward);
});
