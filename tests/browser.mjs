import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { cpus, release } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import { preview } from 'vite';

const output = '.test-output';
const viewport = { width: 1920, height: 1080 };
const channel = process.env.PARKING_BROWSER_CHANNEL ?? 'chrome';
const round = value => Math.round(value * 100) / 100;
const report = { viewport, browser: channel, os: `${process.platform} ${release()}`, cpu: cpus()[0].model, checks: [] };

function passed(message) {
  console.log(`✓ ${message}`);
  report.checks.push(message);
}

await mkdir(output, { recursive: true });
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
const address = server.httpServer.address();
const origin = `http://127.0.0.1:${address.port}`;

try {
  const browser = await chromium.launch({ channel, headless: false });
  try {
    const context = await browser.newContext({ viewport, screen: viewport, deviceScaleFactor: 1 });
    await context.addInitScript(() => {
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
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
      if (message.type() === 'warning') warnings.push(message.text());
    });
    page.on('response', response => {
      if (!response.url().startsWith(origin)) return;
      if (response.status() >= 400) errors.push(`HTTP ${response.status()} ${response.url()}`);
      else if (/\.(glb|gltf|bin)$/.test(response.url())) loadedModels.add(response.url().split('.').at(-1));
    });
    page.on('requestfailed', request => {
      if (request.url().startsWith(origin)) errors.push(`${request.failure()?.errorText} ${request.url()}`);
    });

    const screenshot = name => page.screenshot({ path: `${output}/${name}.png`, timeout: 12000 });
    const state = () => page.evaluate(() => window.__parkingTest?.());
    const active = s => s.vehicles.find(vehicle => vehicle.id === s.driving);
    const taskVehicle = s => s.vehicles.find(vehicle => vehicle.id === s.jobs.find(job => job.phase === s.task)?.vehicle);
    const roofMarker = (kind, label) => page.locator(`#objective[data-kind="${kind}"][data-side=""]`)
      .getByText(label, { exact: true });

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
      const current = await state();
      await look(-angularDifference(current.player.yaw, yaw) / 0.00265, 0);
      await until('Yürüme kamerası hedef yöne dönmeli', s => Math.abs(angularDifference(s.player.yaw, yaw)) < 0.045);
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

    const incoming = await until('Müşteri girişe doğru hareket etmeli', s => s.task === 'arriving' && taskVehicle(s).speed > 0.8);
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
    await page.locator('#toast-text').getByText('Mercan sedan · 06 numaralı park yeri', { exact: true }).waitFor({ timeout: 2500 });
    await enter();
    await page.keyboard.down('s');
    try {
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
    await page.locator('#objective').waitFor({ state: 'hidden', timeout: 2500 });
    passed('Aynı araç rengiyle geri çağrıldı. Teslim onayından sonra +50 ödendi ve araç AYRILIYOR işaretiyle çıkıştan geçti');

    const suv = await until('İkinci müşteri SUV ile gelmeli', s => s.task === 'dropoff' && taskVehicle(s)?.asset === 'suv-luxury', 16000);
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
    await walkTo(5.25, -4.2);
    await walkTo(5.25, 5.75);
    const van = await until('Üçüncü müşteri minibüs ile gelmeli', s => s.task === 'dropoff' && taskVehicle(s)?.asset === 'van', 16000);
    await walkTo(6.3, taskVehicle(van).z - 0.81);
    await enter();
    await held(['w'], s => active(s).z < -2.25, 'Minibüs SUV’a yaklaşmalı');
    const contact = await held(['w'], s => Math.abs(active(s).speed) < 0.10, 'Minibüs park edilmiş SUV’a yaklaşınca durmalı');
    const parkedSuv = contact.vehicles.find(vehicle => vehicle.id === taskVehicle(suv).id);
    const stoppedVan = active(contact);
    const gap = stoppedVan.z - stoppedVan.halfLength - (parkedSuv.z + parkedSuv.halfLength);
    assert.ok(gap >= -0.01 && gap < 0.12, `Minibüs ile SUV arasındaki mesafe: ${gap}`);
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
    assert.deepEqual(errors, []);
    report.warnings = warnings;
    passed(`Yüksek ayarda sürüş kamerası ölçümü ${round(report.performance.fps)} FPS`);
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
