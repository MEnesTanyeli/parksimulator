import assert from 'node:assert/strict';
import test from 'node:test';
import { gameConfig, layout, vehicleSpecs } from '../src/config.ts';
import { EconomyManager } from '../src/customers/EconomyManager.ts';
import { arrivalRoute, departureRoute } from '../src/customers/Route.ts';
import { createBox, overlapsBox, overlapsCircle, setBoxPose } from '../src/math.ts';
import { fitInBay, ParkingManager } from '../src/parking/ParkingManager.ts';
import { CollisionWorld } from '../src/world/CollisionWorld.ts';
import { EnvironmentManager } from '../src/world/EnvironmentManager.ts';

test('game time moves through morning, noon and evening while weather changes', () => {
  const environment = new EnvironmentManager();
  assert.equal(environment.timeLabel, '08:00');
  assert.equal(environment.dayPart, 'morning');
  assert.equal(environment.weather, 'sunny');

  environment.setTime(40);
  assert.equal(environment.dayPart, 'morning');
  assert.equal(environment.weather, 'rainy');

  environment.setTime(160);
  assert.equal(environment.dayPart, 'noon');
  assert.equal(environment.weather, 'sunny');

  environment.setTime(450);
  assert.equal(environment.dayPart, 'evening');
  assert.equal(environment.weather, 'sunny');
});

test('game clock wraps to the next morning after the evening', () => {
  const environment = new EnvironmentManager();
  environment.setTime(0);
  assert.equal(environment.timeLabel, '08:00');
  assert.equal(environment.dayPart, 'morning');
});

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

test('any empty bay can be selected and an occupied bay stays with its customer until clear', () => {
  const parking = new ParkingManager();
  const [other, , , free] = parking.bays;
  const vehicle = { box: createBox(free.x, free.z, 0.95, 2.2), speed: 0 };
  assert.equal(parking.nearest(vehicle), free);
  assert.equal(parking.park(11, vehicle, free), true);
  assert.equal(parking.occupied, 1);
  assert.equal(parking.nearest(vehicle), undefined);
  assert.equal(parking.park(12, vehicle, free), false);
  setBoxPose(vehicle.box, other.x, other.z, 0);
  assert.equal(parking.park(11, vehicle, other), false);
  setBoxPose(vehicle.box, free.x, free.z, 0);
  parking.releaseWhenClear(11, vehicle, free);
  assert.equal(free.state, 'occupied');
  setBoxPose(vehicle.box, free.x, free.z + 6, 0);
  parking.releaseWhenClear(11, vehicle, free);
  assert.equal(free.state, 'empty');
  assert.equal(parking.occupied, 0);
});

test('all six bays can be occupied independently', () => {
  const parking = new ParkingManager();
  for (const bay of parking.bays) {
    assert.equal(parking.hasFreeBay, true);
    const vehicle = { box: createBox(bay.x, bay.z, 0.95, 2.2), speed: 0 };
    assert.equal(parking.park(bay.id, vehicle, bay), true);
  }
  assert.equal(parking.occupied, 6);
  assert.equal(parking.hasFreeBay, false);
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

test('the intake box fits an incoming car but does not accept the return', () => {
  const vehicle = { box: createBox(layout.intake.x, layout.intake.z, 0.95, 2.2), speed: 0 };
  assert.equal(fitInBay(vehicle, layout.intake), 'aligned');
  assert.equal(fitInBay(vehicle, layout.returnBay), 'outside');
  setBoxPose(vehicle.box, layout.returnBay.x, layout.returnBay.z, Math.PI);
  assert.equal(fitInBay(vehicle, layout.returnBay), 'aligned');
});

test('arrivals cross the entry and both return orientations cross the exit', () => {
  const pose = { x: 0, z: 0, yaw: 0 };
  function crossesGate(route, gate, southbound) {
    for (let distance = 0; distance <= route.length; distance += 0.06) {
      route.sample(distance, pose);
      if (Math.abs(pose.z - gate.z) < 0.05) {
        assert.ok(Math.abs(pose.x - gate.x) < 0.25);
        assert.equal(Math.cos(pose.yaw) < 0, southbound);
        return;
      }
    }
    assert.fail('Route did not cross the gate');
  }

  const arrival = arrivalRoute();
  crossesGate(arrival, layout.entry, false);
  arrival.sample(arrival.length, pose);
  assert.deepEqual(pose, { x: layout.intake.x, z: layout.intake.z, yaw: 0 });
  for (const yaw of [0, Math.PI]) {
    const departure = departureRoute({ get x() { return layout.returnBay.x + 0.08; }, get z() { return layout.returnBay.z; }, get yaw() { return yaw; } });
    departure.sample(0, pose);
    assert.deepEqual(pose, { x: layout.returnBay.x + 0.08, z: layout.returnBay.z, yaw });
    assert.ok(Number.isFinite(departure.length));
    crossesGate(departure, layout.exit, true);
    departure.sample(departure.length, pose);
    assert.equal(pose.x, 40);
    assert.equal(pose.z, layout.road.farLane);
  }
});

test('departure identifies when an otherwise clear door is in the outgoing car’s path', () => {
  const spec = vehicleSpecs[0];
  const body = createBox(-0.23, 7.35, spec.halfWidth, spec.halfLength, Math.PI - 0.08);
  const route = departureRoute(body);
  const radius = 0.31;
  const width = body.halfWidth + radius + 0.125;
  const door = side => [body.x + side * body.cos + spec.doorZ * body.sin, body.z - side * body.sin + spec.doorZ * body.cos];
  assert.equal(route.passesNear(body, ...door(-width), radius), true);
  assert.equal(route.passesNear(body, ...door(width), radius), false);
});

test('a delivery pays exactly once for each customer ID', () => {
  const economy = new EconomyManager();
  assert.equal(economy.balance, gameConfig.startingMoney);
  assert.equal(economy.payDelivery(1), gameConfig.deliveryReward);
  assert.equal(economy.payDelivery(1), 0);
  assert.equal(economy.payDelivery(2), gameConfig.deliveryReward);
  assert.equal(economy.balance, gameConfig.startingMoney + 2 * gameConfig.deliveryReward);
});
