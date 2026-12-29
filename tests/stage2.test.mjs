import assert from 'node:assert/strict';
import test from 'node:test';
import { extraSedans, gameConfig, layout, sedanSpec, vehicleClasses, vehicleSpecs } from '../src/config.ts';
import { complaintEvidence, damageAt, makeComplaint, resolveService, rollTip } from '../src/customers/ServiceRules.ts';
import { createBox, setBoxPose } from '../src/math.ts';
import { parkingQuality } from '../src/parking/ParkingManager.ts';
import { EconomyManager, levelForXp, saveKey } from '../src/customers/EconomyManager.ts';
import { acceptsArrivals, shiftHour, shiftTime } from '../src/world/ShiftClock.ts';
import { valetPath } from '../src/vehicles/ValetPath.ts';

const service = () => ({ patience: 1, intakeWait: 1, returnWait: 3, quality: 100,
  entryDamage: 'light', entryRecorded: true, impacts: [], complaintChecked: false });

const fleet = [...vehicleSpecs, ...extraSedans.map(model => sedanSpec(model))];

test('Araç filosu iki yönde bütün park ve teslim alanlarına sığar', () => {
  assert.equal(vehicleClasses.car.fee, 50);
  assert.equal(vehicleClasses.large.fee, 80);
  for (const spec of fleet) {
    for (const area of [...layout.bays, layout.intake, layout.returnBay]) {
      const vehicle = { box: createBox(area.x, area.z, spec.halfWidth, spec.halfLength), speed: 0 };
      assert.equal(parkingQuality(vehicle, area), 100);
      setBoxPose(vehicle.box, area.x, area.z, Math.PI);
      assert.equal(parkingQuality(vehicle, area), 100);
      setBoxPose(vehicle.box, area.x + 0.2, area.z + 0.2, Math.PI + 0.08);
      assert.ok(parkingQuality(vehicle, area) < 90);
      vehicle.speed = 1;
      assert.equal(parkingQuality(vehicle, area), 0);
    }
  }
});

test('Çarpışma şiddeti ve büyük araç ücreti hızdan hesaplanır', () => {
  assert.equal(damageAt(0.8, 'car', 1, true), null);
  for (const [speed, cost] of gameConfig.service.damage) {
    assert.equal(damageAt(speed, 'car', 1, true).cost, cost);
    assert.equal(damageAt(speed, 'large', 1, false).cost, cost * 1.5);
  }
});

test('Kamera geçmişi, tazminat ve bahşiş birlikte değerlendirilir', () => {
  const job = service();
  assert.equal(resolveService(job, 1, false).chance, 0);
  assert.equal(resolveService(job, 2, false).chance, 0.5);
  assert.equal(rollTip(0.5, 0.5, 0), 0);
  assert.deepEqual([0, .46, .76, .91, .99].map(roll => rollTip(.5, .1, roll)), [5, 10, 15, 25, 50]);
  job.returnWait = 26;
  assert.equal(resolveService(job, 3, true).chance, 0);
  job.returnWait = 1;
  job.complaint = makeComplaint(job, 0);
  assert.equal(makeComplaint(job, 0.9), undefined);
  job.complaint.decision = 'reject';
  assert.equal(complaintEvidence(job), 'clear');
  assert.ok(resolveService(job, 4, true).satisfaction > resolveService(job, 4, false).satisfaction);
  job.entryRecorded = false;
  job.impacts.push(damageAt(4, 'car', 10, false));
  assert.equal(complaintEvidence(job), 'partial');
  job.impacts.push(damageAt(4, 'car', 12, true));
  assert.equal(complaintEvidence(job), 'damage');
  job.complaint = { ...makeComplaint(job, 0), decision: 'pay' };
  const result = resolveService(job, 4, true);
  assert.equal(result.compensation, 30);
  assert.equal(result.deduction, 0);
  assert.equal(result.chance, 0);
});

function storageFor(data) {
  const storage = new Map([[saveKey, JSON.stringify(data)]]);
  return { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
}

test('Ücret, XP, bahşiş ve aktif vardiya aynı kayıttan yüklenir; müşteri tekrar ödenmez', () => {
  const storage = storageFor({ version: 2, day: 2, balance: 10, xp: 119, nextId: 9, owned: ['vending'] });
  let economy = new EconomyManager(storage);
  const id = economy.allocateCustomer();
  const receipt = economy.settle(id, 'large', service(), () => 0);
  assert.deepEqual([receipt.fee, receipt.tip, receipt.extras, receipt.xp], [80, 5, 3, 25]);
  economy.checkpoint({ clock: 42, current: null, nextArrival: 55, jobs: [] });
  economy = new EconomyManager(storage);
  assert.deepEqual([economy.balance, economy.xp, economy.level, economy.day], [98, 144, 3, 2]);
  assert.equal(economy.active.clock, 42);
  assert.equal(economy.settle(id, 'large', service(), () => assert.fail('Tekrar bahşiş hesaplandı')), undefined);
  assert.equal(economy.allocateCustomer(), id + 1);
});

test('Mağaza kilitleri, kayıt migrasyonu ve günlük personel gideri', () => {
  const storage = storageFor({ version: 1, day: 5, balance: 3500, xp: 1020, owned: ['camera'] });
  const economy = new EconomyManager(storage);
  assert.deepEqual(gameConfig.progression.xpThresholds.map(levelForXp), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(economy.buy('camera'), false);
  assert.equal(economy.buy('assistant'), true);
  assert.equal(economy.balance, 2000);
  economy.setAssistant(false);
  economy.finishShift();
  economy.finishShift();
  assert.equal(economy.report().wages, 55);
  assert.equal(economy.balance, 1945);
  economy.nextShift();
  assert.equal(economy.day, 6);
  assert.equal(economy.report().wages, 0);
  assert.equal(new EconomyManager(storage).owns('assistant'), true);
  const beginner = new EconomyManager(storageFor({ version: 2, balance: 5000 }));
  assert.equal(beginner.buy('camera'), false);
});

test('Normal vardiya sekiz dakikada kapanır; gece kabulü aydınlatma ister', () => {
  assert.equal(shiftTime(shiftHour(0)), '08:00');
  assert.equal(shiftTime(shiftHour(480)), '18:00');
  assert.equal(acceptsArrivals(479.99, false), true);
  assert.equal(acceptsArrivals(480, false), false);
  assert.equal(acceptsArrivals(480, true), true);
  assert.equal(acceptsArrivals(768, true), false);
  assert.equal(shiftTime(shiftHour(770)), '24:00');
});

test('Yardımcı vale filo modelleriyle park ve geri teslim için manevra bulur', () => {
  for (const spec of fleet) {
    const outbound = valetPath({ ...layout.intake, yaw: 0 }, layout.bays[5], 0, spec, () => false, layout.assistantDrivingArea);
    assert.ok(outbound, spec.asset + ' park manevrası');
    const returned = valetPath(outbound.at(-1), layout.returnBay, Math.PI, spec, () => false, layout.assistantDrivingArea);
    assert.ok(returned, spec.asset + ' teslim manevrası');
    for (const [path, goal] of [[outbound, layout.bays[5]], [returned, layout.returnBay]]) {
      const pose = path.at(-1);
      const box = createBox(pose.x, pose.z, spec.halfWidth, spec.halfLength, pose.yaw);
      assert.ok(parkingQuality({ box, speed: 0 }, goal) >= 70);
    }
  }
});
