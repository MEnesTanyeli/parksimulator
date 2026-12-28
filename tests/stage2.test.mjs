import assert from 'node:assert/strict';
import test from 'node:test';
import { gameConfig, layout, vehicleClasses, vehicleSpecs } from '../src/config.ts';
import { complaintEvidence, damageAt, makeComplaint, resolveService, rollTip } from '../src/customers/ServiceRules.ts';
import { createBox, setBoxPose } from '../src/math.ts';
import { parkingQuality } from '../src/parking/ParkingManager.ts';

const service = () => ({ patience: 1, intakeWait: 1, returnWait: 3, quality: 100,
  entryDamage: 'light', entryRecorded: true, impacts: [], complaintChecked: false });

test('Üç mevcut model iki yönde bütün park ve teslim alanlarına sığar', () => {
  assert.equal(vehicleClasses.car.fee, 50);
  assert.equal(vehicleClasses.large.fee, 80);
  for (const spec of vehicleSpecs) {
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
