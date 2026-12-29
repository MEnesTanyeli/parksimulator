import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { cpus, release } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { extraSedans, gameConfig, layout, pilotSedan, sedanSpec } from '../src/config.ts';
import { arrivalRoute } from '../src/customers/Route.ts';

const pilot = process.env.PARKING_BROWSER_PILOT === '1';
const output = pilot ? '.test-output/pilot' : '.test-output';
const viewport = { width: 1920, height: 1080 };
const channel = process.env.PARKING_BROWSER_CHANNEL ?? 'chrome';
const round = value => Math.round(value * 100) / 100;
const report = { viewport, browser: channel, os: `${process.platform} ${release()}`, cpu: cpus()[0].model, checks: [] };

function passed(message) {
  console.log(`✓ ${message}`);
  report.checks.push(message);
}

await mkdir(output, { recursive: true });
const server = await preview({
  mode: pilot ? 'local-car' : 'production',
  preview: { host: '127.0.0.1', port: 0 },
});
const address = server.httpServer.address();
const origin = `http://127.0.0.1:${address.port}`;

try {
  const browser = await chromium.launch({ channel, headless: process.env.PARKING_BROWSER_VISIBLE !== '1' });
  try {
    const context = await browser.newContext({ viewport, screen: viewport, deviceScaleFactor: 1 });
    await context.addInitScript(() => {
      // Use the long arrival interval while capturing the first complete valet job.
      if (location.search === '?test') Math.random = () => 0.999;
      if (location.search === '?test&fleet-arrival=1') {
        localStorage.removeItem('parking-empire-business-test');
        Math.random = () => 0;
      }
      if (location.hash.startsWith('#save=')) {
        localStorage.setItem('parking-empire-business-test', decodeURIComponent(location.hash.slice(6)));
        history.replaceState(null, '', location.pathname + location.search);
      }
      let tones = 0;
      const original = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...args) {
        if (this.context.state === 'running') tones++;
        return original.apply(this, args);
      };
      window.parkingTestTones = () => tones;
    });
    const page = await context.newPage();
    const errors = [];
    const warnings = [];
    const loadedModels = new Set();
    const loadedSedans = new Set();
    let pilotLoads = 0;
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
      if (message.type() === 'warning') warnings.push(message.text());
    });
    page.on('response', response => {
      if (!response.url().startsWith(origin)) return;
      if (response.status() >= 400) errors.push(`HTTP ${response.status()} ${response.url()}`);
      else if (/\.(glb|gltf|bin)$/.test(response.url())) loadedModels.add(response.url().split('.').at(-1));
      if (/\/Car\.001-[\w-]+\.js$/.test(response.url())) pilotLoads++;
      const localSedan = /\/(Car\.(?!001)\d{3})-[\w-]+\.js$/.exec(response.url());
      if (localSedan) loadedSedans.add(localSedan[1]);
    });
    page.on('requestfailed', request => {
      if (!request.url().startsWith(origin)) return;
      const reason = request.failure()?.errorText;
      if (reason === 'net::ERR_ABORTED' && request.url() === `${origin}/icon.png`) return;
      errors.push(`${reason} ${request.url()}`);
    });

    const screenshot = name => page.screenshot({ path: `${output}/${name}.png`, timeout: 12000 });
    const state = () => page.evaluate(() => window.__parkingTest?.());
    const active = s => s.vehicles.find(vehicle => vehicle.id === s.driving);
    const taskVehicle = s => s.vehicles.find(vehicle => vehicle.id === s.jobs.find(job => job.phase === s.task)?.vehicle);
    const roofMarker = (kind, label) => page.locator(`#objective[data-kind="${kind}"][data-side=""]`)
      .getByText(label, { exact: true });

    const service = changes => ({ patience: 0, intakeWait: 0, returnWait: 0, quality: 100, entryDamage: null,
      entryRecorded: false, impacts: [], complaintChecked: false, ...changes });
    const job = (id, vehicle, phase, area, options = {}) => ({
      id, vehicle, phase, pose: { x: area.x, z: area.z, yaw: 0 }, bay: null, occupied: false,
      readyAt: 0, waitSince: 0, service: service(), seed: 23, entryLogged: true, routeDistance: 0, ...options,
    });
    let scenario = 0;
    async function seedShift({ level, balance = 0, owned = [], assistant = false, clock = 0, current = null, jobs = [] }) {
      const data = { version: 2, balance, xp: gameConfig.progression.xpThresholds[level - 1], day: 1, nextId: 10,
        ledger: [], owned, assistant, assistantWorked: assistant, shiftFinished: false,
        active: { clock, nextArrival: 10_000, current, jobs } };
      await page.goto(origin + '/?test&scenario=' + (++scenario) + '#save=' + encodeURIComponent(JSON.stringify(data)));
      await page.locator('#start').waitFor({ state: 'visible', timeout: 25000 });
      await page.locator('#start').focus();
      await page.keyboard.press('Enter');
      if (jobs.find(entry => entry.id === current)?.phase !== 'dispute' && (jobs.length || clock < 480 || owned.includes('lighting'))) {
        await until('Kayıt yüklendi ve fare kilidi hazır', s => s.mode === 'play' && s.pointerLocked && s.clock >= clock + 0.24);
      }
    }

    async function until(description, predicate, timeout = 6000) {
      const start = Date.now();
      do {
        const current = await state();
        if (current && predicate(current)) return current;
        await delay(22);
      } while (Date.now() - start < timeout);
      const current = await state();
      throw new Error(`${description}. Durum: ${JSON.stringify(current)}. Tarayıcı: ${errors.join(' | ')}`);
    }

    async function held(keys, predicate, description, timeout = 6000) {
      for (const key of keys) await page.keyboard.down(key);
      try { return await until(description, predicate, timeout); }
      finally { for (const key of keys.toReversed()) await page.keyboard.up(key); }
    }

    async function forSeconds(keys, seconds) {
      const { clock } = await state();
      return held(keys, current => current.clock >= clock + seconds, `${seconds} sn giriş süresi`);
    }

    const angularDifference = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
    const radians = degrees => degrees * Math.PI / 180;
    const rotation = (from, to) => angularDifference(radians(from.spin), radians(to.spin));

    function checkRoll(before, after, distance, tolerance = 0.02) {
      assert.equal(before.wheels.length, 4);
      assert.equal(after.wheels.length, 4);
      before.wheels.forEach((wheel, i) => {
        const expected = -distance / wheel.radius;
        const difference = Math.abs(angularDifference(expected, rotation(wheel, after.wheels[i])));
        assert.ok(difference < tolerance, `Tekerlek ${i + 1} dönüş hatası ${difference} rad.`);
      });
    }

    function checkSteering(visual, direction) {
      assert.ok(visual.wheels.slice(0, 2).every(wheel => wheel.steer * direction > 12));
      assert.ok(visual.wheels.slice(2).every(wheel => Math.abs(wheel.steer) < 0.01));
    }


    async function look(dx, dy) {
      // CDP positions are absolute. Deliver relative mouse deltas to the same DOM input listener.
      await page.evaluate(({ dx, dy }) => {
        const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 120));
        for (let i = 0; i < steps; i++) {
          document.getElementById('viewport').dispatchEvent(new MouseEvent('mousemove', {
            movementX: Math.round(dx / steps), movementY: Math.round(dy / steps), bubbles: true, buttons: 1,
          }));
        }
      }, { dx, dy });
    }

    async function face(yaw) {
      let current = await state();
      for (let attempt = 0; attempt < 3; attempt++) {
        const offset = angularDifference(current.player.yaw, yaw);
        if (Math.abs(offset) < 0.018) return;
        await look(-offset / 0.00265, 0);
        const clock = current.clock;
        current = await until('Yürüme kamerası yerleşmeli', s => s.clock >= clock + 0.19);
      }
      assert.ok(Math.abs(angularDifference(current.player.yaw, yaw)) < 0.045, `Yürüme kamerası hedef yöne dönmeli (${current.player.yaw}, ${yaw}).`);
    }

    async function walkTo(x, z, tolerance = 0.28) {
      const { player } = await state();
      await face(Math.atan2(player.x - x, player.z - z));
      await held(['w'], s => Math.hypot(s.player.x - x, s.player.z - z) < tolerance, `(${x}, ${z}) noktasına yürüme`);
      await forSeconds([], 0.20);
    }

    async function enter() {
      await page.keyboard.press('e');
      const current = await until('E ile araca binme', s => s.driving !== null);
      assert.ok(current.camera[1] > 2.35);
      await page.locator('#vehicle-hud').waitFor({ state: 'visible' });
      return current;
    }

    async function brake() {
      await held(['Space'], s => Math.abs(active(s).speed) < 0.05, 'El freni aracı durdurmalı');
    }

    const loadStart = performance.now();
    await page.goto(`${origin}/?test`, { waitUntil: 'domcontentloaded' });
    await page.locator('#start').waitFor({ state: 'visible', timeout: 25000 }).catch(error => {
      throw new Error(`${error.message}. Tarayıcı: ${errors.join(' | ')}`);
    });
    const intro = await state();
    report.loadMs = round(performance.now() - loadStart);
    report.renderer = intro.renderer;
    report.backend = intro.backend;
    report.browserVersion = browser.version();
    assert.match(intro.backend, /WebGL 2\.0/);
    assert.equal(intro.width, viewport.width);
    assert.equal(intro.height, viewport.height);
    assert.equal(intro.glError, 0);
    assert.deepEqual(loadedModels, new Set(['glb', 'gltf', 'bin']));
    assert.equal(pilotLoads, 1);
    assert.equal(loadedSedans.size, 0);
    const menuSedan = intro.vehicles.find(vehicle => vehicle.asset === 'sedan');
    assert.equal(menuSedan.visual?.id, pilot ? pilotSedan.id : undefined);
    if (pilot) {
      menuSedan.visual.wheels.forEach(({ position }, i) => {
        assert.ok(position.every((value, axis) => Math.abs(value - pilotSedan.wheels[i].position[axis]) < 0.001));
      });
    }
    await screenshot('ana-menu');
    passed('Üretim çıktısı WebGL2 ile 1920 × 1080 çözünürlükte açıldı, GLB ve glTF modelleri yüklendi');

    await page.locator('#menu-settings').click();
    await page.locator('[data-quality=low]').click();
    await until('Düşük kalite ve kapalı gölge', s => s.settings.quality === 'low' && s.settings.shadows === 'off' && s.width === 1382);
    await page.locator('[data-quality=medium]').click();
    await until('Orta kalite ve yumuşak gölge', s => s.settings.quality === 'medium' && s.settings.shadows === 'soft' && s.width === 1690);
    await page.locator('[data-shadow=high]').click();
    await until('Bağımsız gölge seviyesi', s => s.settings.quality === 'medium' && s.settings.shadows === 'high');
    await page.locator('[data-quality=high]').click();
    await page.locator('#settings-back').click();
    await page.locator('#start').focus();
    await page.keyboard.press('Enter');
    await until('Fare kilidi', s => s.pointerLocked && s.clock > 0.25);
    await delay(170);
    passed('Grafik önayarları ve ayrı gölge seçimi uygulandı');

    let incoming = await until('Müşteri girişe doğru hareket etmeli', s => s.task === 'arriving' && taskVehicle(s).speed > 0.8);
    if (pilot) {
      const before = taskVehicle(incoming);
      incoming = await until('Otomatik geliş dört tekerleği döndürmeli', s =>
        s.task === 'arriving' && rotation(before.visual.wheels[0], taskVehicle(s).visual.wheels[0]) < -0.4);
      const after = taskVehicle(incoming);
      const distance = Math.hypot(after.x - before.x, after.z - before.z);
      checkRoll(before.visual, after.visual, distance, 0.13);
      passed('Müşteri sürüşünde dört tekerlek alınan mesafeyle orantılı döndü');
    }
    await face(0);
    await page.locator('#objective[data-kind="arrival"][data-side="right"] .objective-edge').waitFor({ timeout: 2500 });
    await face(Math.atan2(incoming.player.x - taskVehicle(incoming).x, incoming.player.z - taskVehicle(incoming).z));
    await roofMarker('arrival', 'GELİYOR').waitFor({ timeout: 2500 });
    await screenshot('gelen-musteri');

    const beforeLook = await state();
    await look(95, -38);
    await until('Fare bakışı', s => Math.abs(angularDifference(s.player.yaw, beforeLook.player.yaw)) > 0.21
      && s.player.pitch > beforeLook.player.pitch + 0.06);
    await face(0);
    const walkStart = await state();
    const walked = await forSeconds(['w'], 0.45);
    assert.ok(walkStart.player.z - walked.player.z > 0.8);
    const sprintStart = await forSeconds([], 0.23);
    const sprinted = await forSeconds(['Shift', 's'], 0.45);
    assert.ok(sprinted.player.z - sprintStart.player.z > walkStart.player.z - walked.player.z + 0.32);
    passed('WASD, Shift ve fareyle birinci şahıs kontrolü doğrulandı');

    await forSeconds([], 0.30);
    await walkTo(3.45, 9.4);
    await face(Math.PI);
    const wall = await forSeconds(['w'], 0.85);
    assert.ok(wall.player.z > 10.1 && wall.player.z < 10.45, `Kulübe çarpışması: ${wall.player.z}`);
    await walkTo(-0.99, 9.5);
    await face(Math.PI);
    const barrier = await forSeconds(['w'], 1.4);
    assert.equal(barrier.gates.exit, false);
    assert.ok(barrier.player.z > 12.3 && barrier.player.z < 12.73, `Bariyer çarpışması: ${barrier.player.z}`);
    passed('Yaya kulübenin ve kapalı bariyerin içinden geçemedi');

    await walkTo(-0.99, 7.3);
    const arrival = await until('Müşteri araç alma alanına ulaşmalı', s => s.task === 'dropoff', 13000);
    assert.equal(arrival.money, 0);
    assert.equal(arrival.occupied, 0);
    assert.equal(taskVehicle(arrival).asset, 'sedan');
    assert.deepEqual([taskVehicle(arrival).x, taskVehicle(arrival).z], [8, 6.65]);
    assert.ok(arrival.bays.every(bay => bay.state === 'empty'));
    assert.equal(arrival.jobs[0].bay, null);
    const sedan = taskVehicle(arrival);
    await walkTo(4.15, sedan.z - 1.25);
    const view = await state();
    await face(Math.atan2(view.player.x - sedan.x, view.player.z - sedan.z));
    await look(0, (view.player.pitch + 0.20) / 0.00265);
    await until('Birinci şahıs kadrajı', s => s.player.pitch < -0.17);
    await page.locator('#mission-title').getByText('Aracı teslim al').waitFor();
    await roofMarker('arrival', 'ARACI AL').waitFor({ timeout: 2500 });
    await screenshot('birinci-sahis');
    await walkTo(5.12, sedan.z - 0.48);
    await face(-Math.PI / 2);
    const body = await forSeconds(['w'], 1.02);
    assert.ok(body.near && body.player.x > 6.45 && body.player.x < 6.78, `Araç gövdesi çarpışması: ${body.player.x}`);
    await page.locator('#objective[data-kind="arrival"]').getByText('ARACI AL', { exact: true }).waitFor({ timeout: 2500 });
    await enter();
    await page.locator('#mission-text').getByText('Boş bir park yerine gir ve çizgilerin içinde dur.').waitFor();
    await page.locator('#objective').waitFor({ state: 'hidden' });
    passed('Gelen aracın işareti durunca ARACI AL olarak değişti. Araca E ile binince işaret gizlendi ve gövde çarpışması doğrulandı');

    if (pilot) {
      const stopped = await state();
      const left = await held(['a'], s => active(s).visual.wheels[0].steer > 23, 'Ön tekerlekler sola dönmeli');
      const right = await held(['d'], s => active(s).visual.wheels[0].steer < -23, 'Ön tekerlekler sağa dönmeli');
      checkSteering(active(left).visual, 1);
      checkSteering(active(right).visual, -1);
      checkRoll(active(stopped).visual, active(left).visual, 0);
      checkRoll(active(stopped).visual, active(right).visual, 0);
      await look(-1.32 / 0.0036, -62);
      await page.keyboard.down('d');
      try {
        await until('Gündüz yan görünüşü ve sağ direksiyon', s =>
          s.camera[0] - s.vehicleView.x > 3 && active(s).visual.wheels[0].steer < -32);
        await screenshot('sedan-gunduz-yan');
      } finally {
        await page.keyboard.up('d');
      }
      await look(1.32 / 0.0036, 62);
      const centered = await until('Direksiyon merkezlenmeli', s => Math.abs(active(s).visual.wheels[0].steer) < 0.01);
      const forward = await held(['w'], s => s.vehicleView.z < centered.vehicleView.z - 0.32, 'Sedan ileri yuvarlanmalı');
      checkRoll(active(centered).visual, active(forward).visual, centered.vehicleView.z - forward.vehicleView.z);
      assert.equal(active(forward).visual.head, 0);
      await page.keyboard.down('Space');
      try {
        await until('Fren lambası yanmalı ve araç durmalı', s => active(s).speed === 0 && active(s).visual.tail > 1);
      } finally {
        await page.keyboard.up('Space');
      }
      await until('Fren bırakılınca gündüz stop lambası sönmeli', s => active(s).visual.tail === 0);
      passed('İleri yuvarlanma, dururken bağımsız sağ ve sol direksiyon ve fren lambası doğrulandı');
    }
    await held(['w'], s => active(s).z < -2.37, 'Sedan ileri hareket etmeli');
    await brake();
    await forSeconds([], 0.79);
    const wrong = await state();
    assert.equal(wrong.task, 'parking');
    assert.equal(wrong.occupied, 0);
    assert.equal(wrong.jobs[0].fit, 'outside');
    assert.equal(wrong.money, 0);
    await screenshot('takip-kamerasi');
    passed('Yanlış konumda durmak park görevini ilerletmedi');

    await held(['w'], s => active(s).z < -7.28, 'Sedan 06 numaralı yere ulaşmalı');
    await brake();
    const parked = await until('Hizalı ve durmuş araç park olarak onaylanmalı', s => s.occupied === 1 && s.jobs[0].phase === 'parked');
    assert.equal(parked.bays[5].state, 'occupied');
    assert.equal(await page.evaluate(() => window.parkingTestTones()), 1);
    await page.locator('#toast-title').getByText('Park tamamlandı').waitFor();
    await delay(180);
    await screenshot('park-onayi');
    await page.keyboard.press('e');
    await until('E ile birinci şahıs kameraya dönülmeli', s => !s.driving && s.camera[1] < 1.77);
    passed('Doğru park sesi ve bildirimi tetiklendi, yer doldu ve E ile güvenli iniş yapıldı');

    await page.keyboard.press('Escape');
    const pause = await until('Esc duraklatmalı', s => s.mode === 'pause' && !s.pointerLocked);
    await delay(280);
    assert.equal((await state()).clock, pause.clock);
    await page.locator('#resume').focus();
    await page.keyboard.press('Enter');
    await until('Devam et simülasyonu sürdürmeli', s => s.mode === 'play' && s.pointerLocked && s.clock > pause.clock);

    const recovery = await until('Bekleyen müşteri aracını geri istemeli', s => s.task === 'pickup', 21000);
    assert.equal(recovery.occupied, 1);
    assert.equal(taskVehicle(recovery).id, sedan.id);
    await page.locator('#toast-text').getByText(`${sedan.label} · 06 numaralı park yeri`, { exact: true }).waitFor({ timeout: 2500 });
    await enter();
    const reverseStart = await state();
    await page.keyboard.down('s');
    try {
      if (pilot) {
        const reversing = await until('Pilot sedan geri yuvarlanmalı', s => s.vehicleView.z > reverseStart.vehicleView.z + 0.32);
        checkRoll(active(reverseStart).visual, active(reversing).visual, reverseStart.vehicleView.z - reversing.vehicleView.z);
        passed('Geri viteste dört tekerlek alınan mesafeyle orantılı ters yönde döndü');
      }
      await until('Kamera ölçümü için araç sabit geri vites hızına ulaşmalı', s => active(s).speed < -4.19 && active(s).z > -4.1);
      report.cameraMotion = await page.evaluate(() => new Promise(resolve => {
        const errors = [];
        let start;
        let previous;
        let minGap = Infinity;
        let maxGap = -Infinity;
        function tick(time) {
          start ??= time;
          const { camera, vehicleView } = window.__parkingTest();
          const gap = camera[2] - vehicleView.z;
          minGap = Math.min(minGap, gap);
          maxGap = Math.max(maxGap, gap);
          const dt = previous ? (time - previous.time) / 1000 : 0;
          if (dt >= 0.006 && dt < 0.045) {
            const expected = -vehicleView.speed * dt;
            errors.push(Math.abs(vehicleView.z - previous.z - expected));
          }
          previous = { time, z: vehicleView.z };
          if (time - start < 850) requestAnimationFrame(tick);
          else {
            errors.sort((a, b) => a - b);
            resolve({ frames: errors.length, travelErrorP95: errors[Math.ceil(errors.length * 0.95) - 1], gapSpan: maxGap - minGap });
          }
        }
        requestAnimationFrame(tick);
      }));
      assert.ok(report.cameraMotion.frames >= 16 && report.cameraMotion.travelErrorP95 < 0.015, JSON.stringify(report.cameraMotion));
      assert.ok(report.cameraMotion.gapSpan < 0.025, JSON.stringify(report.cameraMotion));
      passed('Sabit hızda araç ve takip kamerası kareler arasında akıcı ilerledi');
      await until('Geri vitesle araç alma alanına dönülmeli', s => active(s).z >= 6.12, 8500);
    } finally {
      await page.keyboard.up('s');
    }
    await brake();
    await page.locator('#prompt-text').getByText('Araçtan in', { exact: true }).waitFor();
    await page.keyboard.press('e');
    const rejected = await until('Giriş alanında E yalnızca araçtan indirmeli', s => s.driving === null && s.task === 'pickup');
    assert.equal(rejected.money, 0);
    await enter();

    // Make a low-speed U-turn from the intake lane into the adjacent return lane.
    await page.keyboard.down('a');
    try {
      let turning = await state();
      while (active(turning).yaw < 2.89) {
        turning = await held(['w'], s => active(s).speed >= 6.03 || active(s).yaw >= 2.89, 'Araç çıkışa doğru dönmeli');
        if (active(turning).yaw < 2.89) {
          turning = await until('Dönüş hızı düşmeli', s => active(s).speed < 5.72 || active(s).yaw >= 2.89);
        }
      }
    } finally {
      await page.keyboard.up('a');
    }
    if (pilot) checkSteering(active(await state()).visual, 1);
    await brake();
    const alignedReturn = await state();
    const returnedCar = active(alignedReturn);
    assert.ok(Math.abs(returnedCar.x + 1) < 0.8, JSON.stringify(returnedCar));
    await page.locator('#prompt-text').getByText('Aracı teslim et').waitFor();
    await page.locator('#objective').waitFor({ state: 'hidden', timeout: 2500 });
    assert.equal((await state()).money, 0);
    await page.keyboard.press('e');
    const paid = await until('Teslim 50 kazandırmalı', s => s.money === 50 && s.task === 'departing' && s.driving === null);
    assert.equal(paid.occupied, 0);
    assert.equal(taskVehicle(paid).id, sedan.id);
    assert.equal(await page.evaluate(() => window.parkingTestTones()), 2);
    await page.locator('#objective[data-kind="departure"]').getByText('AYRILIYOR', { exact: true }).waitFor({ timeout: 2500 });
    await page.locator('#toast-title').getByText('+50', { exact: true }).waitFor();
    const leaving = await until('Araç teslimden sonra ilerlemeli', s => s.task === 'departing' && taskVehicle(s).z > returnedCar.z + 3.2);
    await face(Math.atan2(leaving.player.x - taskVehicle(leaving).x, leaving.player.z - taskVehicle(leaving).z));
    await roofMarker('departure', 'AYRILIYOR').waitFor({ timeout: 2500 });
    await screenshot('geri-teslim');
    for (let n = 0; n < 5; n++) await page.keyboard.press('e');
    assert.equal((await state()).money, 50);
    const crossing = await until('Müşteri çıkış bariyerini geçmeli', s => s.task === 'departing' && taskVehicle(s).z > 13.05);
    assert.ok(Math.abs(taskVehicle(crossing).x + 1) < 0.4);
    assert.equal(crossing.gates.exit, true);
    assert.equal(crossing.gates.entry, false);
    await until('Müşteri caddeden ayrılmalı', s => !s.jobs.some(job => job.id === 1), 17000);
    passed('Aynı araç rengiyle geri çağrıldı. Teslim onayından sonra +50 ödendi ve araç AYRILIYOR işaretiyle çıkıştan geçti');

    await seedShift({ level: 3, current: 2, jobs: [job(2, 2, 'dropoff', layout.intake)] });
    const suv = await until('Seviye 3 SUV teslim alma', s => s.task === 'dropoff' && taskVehicle(s)?.asset === 'suv-luxury');
    await page.locator('#objective-wait').waitFor({ state: 'visible' });
    await walkTo(6.18, taskVehicle(suv).z - 0.54);
    await enter();
    await held(['w'], s => active(s).z < -3.15, 'SUV ilerlemeli');
    await brake();
    const afterSuvBrake = await state();
    if (active(afterSuvBrake).z > -7.1) {
      await held(['w'], s => active(s).z < -7.22, 'SUV boş 06 alanına girmeli');
      await brake();
    }
    await until('SUV seçilen boş alanda kabul edilmeli', s => s.bays[5].state === 'occupied' && s.bays[4].state === 'empty');
    await page.keyboard.press('e');
    await until('SUV’dan inilmeli', s => !s.driving);
    await seedShift({ level: 3, current: 3, jobs: [
      job(2, 2, 'parked', layout.bays[5], { bay: 6, occupied: true, readyAt: 90 }),
      job(3, 3, 'dropoff', layout.intake),
    ] });
    const van = await until('Seviye 3 minibüs teslim alma', s => s.task === 'dropoff' && taskVehicle(s)?.asset === 'van');
    await walkTo(6.3, taskVehicle(van).z - 0.81);
    await enter();
    await held(['w'], s => active(s).z < -2.25, 'Minibüs SUV’a yaklaşmalı');
    const contact = await held(['w'], s => Math.abs(active(s).speed) < 0.10, 'Minibüs park edilmiş SUV’a yaklaşınca durmalı');
    const parkedSuv = contact.vehicles.find(vehicle => vehicle.id === taskVehicle(suv).id);
    const stoppedVan = active(contact);
    const gap = stoppedVan.z - stoppedVan.halfLength - (parkedSuv.z + parkedSuv.halfLength);
    assert.ok(gap >= -0.01 && gap < 0.12, `Minibüs ile SUV arasındaki mesafe: ${gap}`);
    await forSeconds(['w'], 0.6);
    const impactCounts = await page.evaluate(() => JSON.parse(localStorage.getItem('parking-empire-business-test'))
      .active.jobs.map(job => job.service.impacts.length));
    assert.deepEqual(impactCounts, [1, 1]);
    await held(['s', 'd'], s => active(s).z > -1.3 && Math.abs(active(s).yaw) > 0.15, 'Minibüs geri giderken yön değiştirmeli');
    await brake();
    passed('SUV ve minibüs sürüldü, doluluk ve araçlar arası çarpışma doğrulandı');

    report.performance = await page.evaluate(async () => {
      const intervals = [];
      let previous;
      let start;
      let lastLook = 0;
      const canvas = document.getElementById('viewport');
      await new Promise(resolve => {
        function tick(time) {
          if (start === undefined) start = time;
          if (previous !== undefined) intervals.push(time - previous);
          previous = time;
          if (time - lastLook > 130) {
            lastLook = time;
            canvas.dispatchEvent(new MouseEvent('mousemove', { movementX: 19, buttons: 1, bubbles: true }));
          }
          if (time - start >= 6000) resolve(); else requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      });
      const elapsed = previous - start;
      const sorted = intervals.toSorted((a, b) => a - b);
      return { elapsed, frames: intervals.length, fps: intervals.length * 1000 / elapsed,
        p95FrameMs: sorted[Math.ceil(sorted.length * 0.95) - 1], drawCalls: window.__parkingTest().drawCalls };
    });
    const end = await state();
    assert.equal(end.glError, 0);
    passed(`Yüksek ayarda sürüş kamerası ölçümü ${round(report.performance.fps)} FPS`);
    await seedShift({ level: 3, clock: 12, current: 4, jobs: [job(4, 1, 'dropoff', layout.intake, {
      waitSince: 2, service: service({ patience: 2 }),
    })] });
    await until('Aceleci müşteri süre bitince ayrılır', s => s.task === 'departing');
    await until('Bekleme süresi dolan müşteri çıkışı tamamlar', s => !s.jobs.length, 26000);
    assert.equal((await state()).money, 0);
    passed('Müşterinin aracı zamanında alınmazsa ödeme yapılmadan çıkıştan ayrıldı');

    const dispute = changes => job(4, 2, 'dispute', layout.returnBay, {
      pose: { x: layout.returnBay.x, z: layout.returnBay.z, yaw: Math.PI },
      bay: 6, service: service({ complaint: { amount: 15 }, complaintChecked: true, ...changes }),
    });
    await seedShift({ level: 4, balance: 600, current: 4, jobs: [dispute({ quality: 45 })] });
    await page.locator('#complaint-dialog[open]').waitFor();
    assert.equal(await page.locator('#camera-evidence').isVisible(), false);
    await page.locator('#complaint-pay').click();
    await until('Kamerasız tazminat bir defa düşmeli', s => s.money === 665);
    await seedShift({ level: 5, balance: 600, owned: ['camera'], current: 4, jobs: [
      dispute({ entryRecorded: true, entryDamage: 'light' }),
    ] });
    await page.locator('#camera-evidence summary').click();
    await page.getByText('Karşılaştırma: Otoparkta yeni hasar kaydı yok.').waitFor();
    await screenshot('kamera-incelemesi');
    await page.locator('#complaint-deny').click();
    const reviewed = await until('Kamera ile reddedilen itirazda büyük araç ücreti ödenmeli', s => s.money >= 680);
    await page.reload();
    await page.locator('#start').waitFor({ state: 'visible' });
    await page.locator('#start').focus();
    await page.keyboard.press('Enter');
    await until('Tekrar yükleme sonrasında ödeme ve XP aynen kalmalı', s => s.money === reviewed.money && s.xp === reviewed.xp);
    assert.equal(await page.locator('#complaint-dialog').isVisible(), false);
    passed('Kamerasız ve kameralı şikâyet, 80 $ SUV ücreti ve tekrar yüklemede tek ödeme doğrulandı');

    await seedShift({ level: 7, balance: 900, clock: 470 });
    await until('Gündüz vardiyası başlamalı', s => s.mode === 'play');
    await page.keyboard.press('Escape');
    await page.locator('#open-shop').click();
    assert.equal(await page.locator('[data-upgrade=assistant]').isDisabled(), true);
    await screenshot('gelistirme-magazasi');
    await page.locator('[data-upgrade=lighting]').click();
    await page.locator('#shop-dialog form button').click();
    await page.locator('#resume').focus();
    await page.keyboard.press('Enter');
    await until('Aydınlatma alındığında 18.00 sonrasında kabul devam etmeli', s => s.clock >= 480 && s.money === 150 && s.accepting, 18000);
    const sunset = gameConfig.shift.daylightSeconds;
    await seedShift({ level: 7, clock: sunset - 2, current: 5, jobs: [
      job(5, 1, 'pickup', layout.bays[5], { bay: 6, occupied: true, waitSince: 440 }),
      job(6, 2, 'parked', layout.bays[1], { bay: 2, occupied: true, readyAt: sunset + 60 }),
      job(7, 3, 'parked', layout.bays[3], { bay: 4, occupied: true, readyAt: sunset + 60 }),
    ] });
    const beforeSunset = await state();
    assert.ok(beforeSunset.clock < sunset);
    assert.equal(beforeSunset.headlightVehicle, null);
    assert.deepEqual(beforeSunset.vehicles.map(vehicle => vehicle.headlights), [0, 0, 0]);
    const afterSunset = await until('Kapanıştan sonra geciken araç sahibinin aracı beklemeye devam etmeli', s =>
      s.clock > sunset + 0.2 && !s.accepting && s.task === 'pickup');
    assert.deepEqual(afterSunset.vehicles.map(vehicle => vehicle.headlights), Array(3).fill(gameConfig.headlights.emission));
    assert.equal(afterSunset.headlightVehicle, taskVehicle(afterSunset).id);
    assert.equal(afterSunset.glError, 0);
    passed('Sedan, SUV ve minibüsün farları 18.00’de yandı ve görevli aracın önünü aydınlattı');
    await seedShift({ level: 7, clock: 481 });
    await page.locator('#report-dialog[open]').waitFor();
    await until('Vardiya raporu açıldığında fare serbest kalmalı', s => s.mode === 'report' && !s.pointerLocked);
    await screenshot('vardiya-raporu');
    await page.locator('#next-shift').click();
    await until('Yeni vardiya ertesi gün sabah başlamalı', s => s.day === 2 && s.clock < 3 && s.accepting);
    passed('Seviye kilidi, mağaza bakiyesi, gece vardiyası, geciken teslim ve ertesi gün doğrulandı');

    const limousine = pilot ? extraSedans.find(model => model.category === 'large') : undefined;
    const arrivalPath = limousine ? arrivalRoute().checkpoint() : undefined;
    const valetJob = limousine
      ? job(7, limousine.saveId, 'arriving', layout.intake, { pose: arrivalPath[0], route: arrivalPath, entryLogged: false })
      : job(7, 3, 'dropoff', layout.intake, { waitSince: -5 });
    await seedShift({ level: 9, balance: 1000, owned: ['assistant'], assistant: true, current: 7, jobs: [valetJob] });
    if (limousine) await until('Limuzin giriş bariyerinden geçmeli', s => s.task === 'dropoff', 18000);
    await until('Yardımcı vale aracı üstlenmeli', s => s.assistantBusy && s.task === 'parking');
    await until('Yardımcı vale aracı park etmeli', s => s.occupied === 1 && s.jobs[0]?.phase === 'parked', 18000);
    await until('Yardımcı vale aracı park yerinden almalı', s => s.assistantBusy && s.task === 'pickup', 27000);
    await until('Yardımcı vale teslim ödemesini tamamlamalı', s => s.money >= 1080, 25000);
    if (limousine) await until('Limuzin çıkış rotasını tamamlamalı', s => !s.jobs.length, 21000);
    passed(limousine ? 'Limuzin giriş yaptı, yardımcı vale park ve 80 $ teslimi tamamladı, araç çıkıştan geçti'
      : 'Yardımcı vale minibüsü mevcut sahnede park edip teslim etti');

    if (pilot) {
      await seedShift({ level: 7, owned: ['lighting'], clock: 710, current: 8, jobs: [
        job(7, 2, 'parked', layout.bays[5], { bay: 6, occupied: true, readyAt: 880 }),
        job(8, 4, 'dropoff', layout.intake, { waitSince: 710 }),
      ] });
      const night = await until('Gece far ve stop lambaları otomatik yanmalı', s =>
        taskVehicle(s).visual.head > 1 && taskVehicle(s).visual.tail > 0);
      assert.equal(taskVehicle(night).label, pilotSedan.colors[1].label);
      assert.equal(night.headlightVehicle, taskVehicle(night).id);
      await walkTo(6.22, layout.intake.z - 0.48);
      await enter();
      await look(-2.65 / 0.0036, -62);
      await until('Gece ön görünüşü', s => s.camera[2] - s.vehicleView.z < -2.5 && active(s).visual.head > 1);
      await screenshot('sedan-gece-on');
      await look(2.65 / 0.0036, 62);
      await until('Takip kamerası arkaya dönmeli', s => s.camera[2] - s.vehicleView.z > 4.1);

      const rightTurn = await held(['w', 'd'], s => active(s).yaw < -0.09 && active(s).visual.wheels[0].steer < -18, 'Pilot sedan sağa dönmeli');
      checkSteering(active(rightTurn).visual, -1);
      await held(['w', 'a'], s => active(s).yaw > -0.012, 'Pilot sedan sola düzelmeli');
      await page.keyboard.down('Space');
      try {
        await until('Gece fren lambası stop ışığından parlak olmalı', s =>
          active(s).speed === 0 && active(s).visual.tail > taskVehicle(night).visual.tail + 1);
        await screenshot('sedan-gece-fren');
      } finally {
        await page.keyboard.up('Space');
      }
      await until('Gece fren bırakılınca stop seviyesine dönmeli', s => active(s).visual.tail === taskVehicle(night).visual.tail);
      passed('İki renk, sağa ve sola sürüş, gece farı ve fren ışığı doğrulandı');

      await held(['w'], s => active(s).z < -2.3, 'Pilot sedan park edilmiş SUV’a yaklaşmalı');
      await held(['w'], s => active(s).speed === 0, 'Pilot sedan SUV’a çarpınca durmalı');
      const blocked = await forSeconds(['w'], 0.28);
      const stillBlocked = await forSeconds(['w'], 0.28);
      assert.ok(Math.abs(active(blocked).z - active(stillBlocked).z) < 0.004);
      assert.ok(Math.hypot(active(blocked).x - layout.bays[5].x, active(blocked).z - layout.bays[5].z) < 5.1);
      checkRoll(active(blocked).visual, active(stillBlocked).visual, 0);
      passed('Pilot sedanın araç çarpışmasında tekerlekler ve gövde birlikte durdu');

      loadedSedans.clear();
      await page.goto(`${origin}/?test&fleet-arrival=1`);
      await page.locator('#start').waitFor({ state: 'visible' });
      await page.locator('#start').focus();
      await page.keyboard.press('Enter');
      const newArrival = await until('Yeni sedanlı müşteri giriş bariyerini geçmeli', s => s.task === 'dropoff', 15000);
      assert.equal(taskVehicle(newArrival).visual.id, extraSedans[0].id);
      assert.deepEqual([...loadedSedans], [extraSedans[0].id]);
      await walkTo(6.20, layout.intake.z - 0.48);
      await enter();
      const start = await state();
      const forward = await held(['w'], s => s.vehicleView.z < start.vehicleView.z - 0.31, 'Yeni sedan ileri sürülebilmeli');
      checkRoll(active(start).visual, active(forward).visual, start.vehicleView.z - forward.vehicleView.z);
      passed('Yeni sedan ilk müşteriye atandı, gerektiğinde yüklendi ve sürüldü');

      for (let first = 0; first < extraSedans.length; first += layout.bays.length) {
        const batch = extraSedans.slice(first, first + layout.bays.length);
        await seedShift({ level: 7, jobs: batch.map((model, index) => job(index + 1, model.saveId, 'parked', layout.bays[index], {
          bay: index + 1, occupied: true, readyAt: 100,
        })) });
        const restored = await state();
        assert.equal(restored.occupied, batch.length);
        for (const model of batch) {
          const vehicle = restored.vehicles.find(vehicle => vehicle.id === model.saveId);
          assert.equal(vehicle.visual.id, model.id);
          assert.equal(vehicle.visual.wheels.length, model.tracks ? 12 : 4);
        }
        await face(Math.atan2(restored.player.x + 1, restored.player.z - layout.bays[0].z));
        await screenshot(`filo-${first + 1}`);
      }
      assert.deepEqual([...loadedSedans].sort(), extraSedans.map(model => model.id).sort());
      passed('On ek model kayıtlı park yerlerinde doğru görsel ve hareketli parçalarla açıldı');

      const tracked = extraSedans.find(model => model.tracks);
      await seedShift({ level: 7, clock: 710, current: 8, jobs: [job(8, tracked.saveId, 'dropoff', layout.intake, { waitSince: 710 })] });
      const trackNight = await state();
      assert.equal(trackNight.headlightVehicle, tracked.saveId);
      assert.ok(taskVehicle(trackNight).headlights > 0);
      await walkTo(6.22, layout.intake.z + sedanSpec(tracked).doorZ);
      await enter();
      const trackStart = await state();
      const trackTurn = await held(['w', 'd'], s => active(s).yaw < -0.08, 'Paletli sedan sağa dönebilmeli');
      const rollers = active(trackTurn).visual.wheels;
      assert.ok(rollers.slice(0, 6).every(wheel => wheel.steer < -12));
      assert.ok(rollers.slice(6).every(wheel => Math.abs(wheel.steer) < 0.01));
      assert.ok(rollers.every((wheel, index) => Math.abs(rotation(active(trackStart).visual.wheels[index], wheel)) > 0.5));
      passed('Paletli sedanın ön palet takımları döndü ve on iki makarası hareket etti');
    } else {
      const saved = extraSedans.find(model => model.category === 'large');
      await seedShift({ level: 4, current: 8, jobs: [job(8, saved.saveId, 'pickup', layout.bays[5], { bay: 6, occupied: true })] });
      const restored = await state();
      assert.equal(taskVehicle(restored).id, saved.saveId);
      assert.equal(taskVehicle(restored).visual.id, saved.id);
      assert.equal(restored.occupied, 1);
      assert.deepEqual([...loadedSedans], [saved.id]);
      passed('Standart derlemede kay\u0131tl\u0131 limuzin modeli ve park dolulu\u011fu geri y\u00fcklendi');
    }
    assert.deepEqual(errors, []);
    report.warnings = warnings;
  } finally {
    await browser.close();
  }
} catch (error) {
  report.error = String(error.stack ?? error);
  throw error;
} finally {
  await writeFile(`${output}/browser.json`, JSON.stringify(report, null, 2) + '\n');
  await new Promise(resolve => server.httpServer.close(resolve));
}
