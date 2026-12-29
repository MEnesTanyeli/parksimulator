import { FILLMODE_NONE, RESOLUTION_FIXED, Vec3, type AppBase, type WebglGraphicsDevice } from 'playcanvas';
import { fleetChoices, gameConfig, graphicsPresets, layout, type Upgrade } from './config.ts';
import type { AssetManager } from './assets/AssetManager.ts';
import { GameAudio } from './audio/GameAudio.ts';
import { CustomerManager, type CustomerEvent, type JobPhase } from './customers/CustomerManager.ts';
import { EconomyManager, saveKey } from './customers/EconomyManager.ts';
import { qualityLabel } from './customers/ServiceRules.ts';
import { ParkingManager } from './parking/ParkingManager.ts';
import { CameraController } from './player/CameraController.ts';
import { DesktopInput } from './player/Input.ts';
import { InteractionManager } from './player/InteractionManager.ts';
import { PlayerController } from './player/PlayerController.ts';
import type { MarkerKind, UIManager } from './ui/UIManager.ts';
import { BusinessUI, dollars } from './ui/BusinessUI.ts';
import { VehicleManager } from './vehicles/VehicleManager.ts';
import { shiftHour } from './world/ShiftClock.ts';
import { WorldManager } from './world/WorldManager.ts';

type Mode = 'intro' | 'play' | 'pause' | 'complaint' | 'report' | 'error';

const bayName = (id: number) => String(id).padStart(2, '0');

const statusMarkers: Partial<Record<JobPhase, { label: string; kind: MarkerKind }>> = {
  arriving: { label: 'GELİYOR', kind: 'arrival' },
  dropoff: { label: 'ARACI AL', kind: 'arrival' },
  departing: { label: 'AYRILIYOR', kind: 'departure' },
};

export class GameCore {
  private readonly world: WorldManager;
  private readonly player: PlayerController;
  private readonly vehicles: VehicleManager;
  private readonly camera: CameraController;
  private readonly customers: CustomerManager;
  private readonly interaction: InteractionManager;
  private readonly input: DesktopInput;
  private readonly parking = new ParkingManager();
  private readonly economy: EconomyManager;
  private readonly business: BusinessUI;
  private readonly audio = new GameAudio();
  private readonly markerPosition = new Vec3();
  private mode: Mode = 'intro';
  private accumulator = 0;
  private nextHudUpdate = 0;

  constructor(private readonly app: AppBase, assets: AssetManager, private readonly ui: UIManager) {
    const testing = new URLSearchParams(location.search).has('test');
    this.economy = new EconomyManager({
      getItem: key => window.localStorage.getItem(key),
      setItem: (key, value) => window.localStorage.setItem(key, value),
    }, testing ? saveKey + '-test' : saveKey);
    this.world = new WorldManager(app, assets);
    this.vehicles = new VehicleManager(this.world.root, assets, this.world.collisions, this.world.contactShadow,
      key => this.ui.vehicleEnabled(key));
    this.player = new PlayerController(this.world.collisions);
    this.camera = new CameraController(app, ui.canvas, this.world.collisions);
    this.customers = new CustomerManager(this.vehicles, this.parking, this.economy, event => this.onCustomerEvent(event));
    this.interaction = new InteractionManager(this.player, this.world, this.customers, this.camera, text => this.ui.flash('notice', text));
    this.input = new DesktopInput(ui.canvas, () => this.pause());
    this.business = new BusinessUI(this.economy, upgrade => this.buy(upgrade),
      active => { this.economy.setAssistant(active); this.syncUpgrades(); this.app.renderNextFrame = true; },
      decision => { this.customers.resolveComplaint(decision); this.play(); },
      () => this.nextShift());
    this.vehicles.showMenuVehicles();
    this.ui.createSlots(this.parking.bays.length);
    if (this.economy.active || this.economy.finished) this.ui.continueLabel();
    this.ui.connect(() => this.play(), () => this.play(), () => this.applyGraphics(),
      fleetChoices.filter(choice => !choice.model || assets.hasLocalModel(choice.model)));
    app.setCanvasFillMode(FILLMODE_NONE);
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('pagehide', () => { if (this.mode !== 'intro') this.customers.save(); });
    this.applyGraphics();

    app.on('update', (dt: number) => this.update(dt));
    app.once('frameend', () => this.ui.show('intro'));
    ui.canvas.addEventListener('webglcontextlost', () => {
      this.mode = 'error';
      this.input.release();
      this.audio.pauseVehicles(true);
      this.ui.fail('Grafik bağlantısı kesildi. Sahneyi yeniden yükle.');
    });

    if (testing) {
      Object.defineProperty(window, '__parkingTest', { value: () => this.snapshot() });
    }
  }

  async loadSavedVehicles(): Promise<void> {
    await Promise.all((this.economy.active?.jobs ?? []).map(job => this.vehicles.load(job.vehicle)));
  }

  private play(): void {
    if (this.mode === 'error' || this.mode === 'play') return;
    if (this.mode === 'intro') {
      this.vehicles.hideMenuVehicles();
      this.customers.restore();
      this.world.environmentAt(this.customers.clock, this.camera.entity);
      this.syncUpgrades();
      if (this.world.collisions.blocksPerson(this.player.x, this.player.z, this.player.radius)) {
        const spawn = layout.playerRecovery.find(([x, z]) => !this.world.collisions.blocksPerson(x, z, this.player.radius));
        if (spawn) this.player.moveTo(spawn[0], spawn[1]);
      }
    }
    if (this.economy.finished) return this.showReport();
    if (this.customers.hasComplaint) return this.showComplaint();
    this.mode = 'play';
    this.app.autoRender = true;
    this.ui.show('play');
    this.nextHudUpdate = 0;
    this.input.enabled = true;
    this.input.capture();
    this.audio.unlock();
    this.world.pauseWeather(false);
  }

  private nextShift(): void {
    this.customers.newShift();
    this.accumulator = 0;
    this.player.moveTo(layout.playerStart.x, layout.playerStart.z);
    this.camera.exit(layout.playerStart.yaw);
    this.play();
  }

  private pause(): void {
    if (this.mode !== 'play') return;
    this.customers.save();
    this.mode = 'pause';
    this.input.release();
    this.ui.show('pause');
    this.app.autoRender = false;
    this.world.pauseWeather(true);
    this.audio.pauseVehicles(true);
  }

  private buy(upgrade: Upgrade): void {
    if (!this.economy.buy(upgrade)) return;
    this.syncUpgrades();
    this.app.renderNextFrame = true;
  }

  private syncUpgrades(): void {
    this.world.upgrades.sync(this.economy.owns('camera'), this.economy.owns('vending'), this.economy.owns('lighting'),
      this.economy.assistant && !this.customers.assistantBusy, this.world.environment.hour >= gameConfig.shift.close);
  }

  private freeze(mode: 'complaint' | 'report'): void {
    this.mode = mode;
    this.input.release();
    this.ui.show('overlay');
    this.app.autoRender = false;
    this.app.renderNextFrame = true;
    this.world.pauseWeather(true);
    this.audio.pauseVehicles(true);
  }

  private showComplaint(): void {
    const job = this.customers.current!;
    this.freeze('complaint');
    this.business.complaint(job.service, job.vehicle.label);
  }

  private showReport(): void {
    this.customers.save();
    this.economy.finishShift();
    this.freeze('report');
    this.business.report();
  }

  private resize(): void {
    const { canvas, settings } = this.ui;
    const scale = graphicsPresets[settings.quality].resolution;
    const width = Math.max(1, Math.round(canvas.clientWidth * scale));
    const height = Math.max(1, Math.round(canvas.clientHeight * scale));
    this.app.setCanvasResolution(RESOLUTION_FIXED, width, height);
    this.app.renderNextFrame = true;
  }

  private applyGraphics(): void {
    const { quality, shadows } = this.ui.settings;
    this.world.applyGraphics(quality, shadows);
    this.resize();
  }

  private update(dt: number): void {
    if (this.mode === 'intro') {
      this.camera.showMenu(dt);
      return;
    }
    if (this.mode !== 'play') return;
    const step = gameConfig.fixedStep;
    const frameDt = Math.min(dt, gameConfig.maximumFrame);
    this.accumulator += frameDt;
    if (this.input.consumeInteraction()) this.interaction.use();
    if (this.customers.hasComplaint) return this.showComplaint();
    const driving = this.interaction.driving;
    while (this.accumulator >= step) {
      this.vehicles.beginStep();
      if (!driving) this.player.update(step, this.input, this.camera.yaw);
      else if (this.customers.canDrive(driving)) {
        driving.drive(step, this.input, (speed, target) => this.customers.impact(driving, speed, target));
      }
      this.world.update(step, this.customers, driving ? null : this.player);
      this.customers.update(step, driving ? null : this.player, driving);
      this.accumulator -= step;
      if (this.customers.hasComplaint) break;
    }
    const job = this.customers.current;
    this.vehicles.syncView(this.accumulator / step, shiftHour(this.customers.clock) >= gameConfig.shift.close, driving ?? job?.vehicle ?? null);
    this.camera.update(frameDt, this.input, this.player, driving);
    const npcVehicle = job && (job.route || this.customers.assistantBusy) ? job.vehicle : null;
    const playerVehicle = driving && this.customers.canDrive(driving) ? driving : null;
    const throttle = this.input.handbrake ? 0 : Math.abs(this.input.forward);
    this.audio.updateVehicles(this.camera.entity, playerVehicle, npcVehicle, throttle);
    this.world.environmentAt(this.customers.clock, this.camera.entity);
    this.syncUpgrades();
    this.interaction.refresh();
    this.world.refresh(this.parking);
    this.ui.interaction(this.interaction.prompt, driving !== null);
    this.ui.vehicle(driving);
    this.syncMarker();
    if (this.customers.hasComplaint) return this.showComplaint();
    if (this.customers.drained) return this.showReport();
    const now = performance.now();
    this.ui.expireToast(now);
    if (now >= this.nextHudUpdate) {
      this.nextHudUpdate = now + 105;
      this.syncHud();
    }
  }

  private syncHud(): void {
    this.ui.economy(this.economy.balance, this.parking);
    this.ui.progression(this.economy.level, this.economy.xp);
    this.ui.environment(this.world.environment.timeLabel, this.world.environment.dayPart, this.world.environment.weather);
    const { current } = this.customers;
    const { driving } = this.interaction;
    if (driving && !this.customers.canDrive(driving)) {
      this.ui.mission('VALE GÖREVİ', 'Park tamamlandı', 'Vale görevine dönmek için araçtan in.');
      return;
    }
    if (!current) {
      const waiting = this.customers.jobs.find(job => job.phase === 'parked');
      if (waiting) {
        const seconds = Math.max(0, Math.ceil(waiting.readyAt - this.customers.clock));
        const suffix = seconds ? ` · ${seconds} sn` : '';
        this.ui.mission(`MÜŞTERİ ${bayName(waiting.id)}${suffix}`, 'Müşteri bekleniyor', 'Aracın geri istenmesini bekle.');
      } else {
        if (this.customers.accepting) this.ui.mission('VALE GÖREVİ', 'Müşteri bekleniyor', 'Gelen araç, girişteki araç alma alanında duracak.');
        else this.ui.mission('VARDİYA', 'Müşteri kabulü kapandı', 'Mevcut araçların teslimatı tamamlanıyor.');
      }
      return;
    }

    const label = `MÜŞTERİ ${bayName(current.id)} · ${current.vehicle.label.toLocaleUpperCase('tr-TR')}`;
    if (this.customers.assistantBusy) {
      this.ui.mission(label, 'Yardımcı vale görevde', current.phase === 'pickup' ? 'Araç geri teslim alanına götürülüyor.' : 'Araç park alanına götürülüyor.');
      return;
    }
    switch (current.phase) {
      case 'arriving': this.ui.mission(label, 'Müşteri yolda', 'Giriş şeridini açık tut.'); break;
      case 'dropoff': this.ui.mission(label, 'Aracı teslim al', 'İşaretli aracın yan kapısına yaklaş.'); break;
      case 'parking': {
        let help = 'Boş bir park yerine gir ve çizgilerin içinde dur.';
        if (current.fit === 'angle' && Math.abs(current.vehicle.speed) < 0.7) help = 'Aracı park çizgilerine paralel hizala.';
        else if (current.fit === 'outside' && Math.abs(current.vehicle.speed) < 0.7) help = 'Aracı çizgilerin içine al.';
        else if (current.fit === 'moving' && Math.abs(current.vehicle.speed) < 1.6) help = 'Parkı onaylamak için tamamen dur.';
        this.ui.mission(label, 'Aracı park et', help);
        break;
      }
      case 'pickup':
        if (driving) this.ui.mission(label, 'Aracı geri teslim et', 'Çıkıştaki geri teslim alanında çizgilere paralel dur ve E tuşuna bas.');
        else if (current.bay?.customer === current.id) {
          this.ui.mission(label, 'Müşteri aracını istiyor', `${bayName(current.bay.id)} numaralı yerdeki araca git.`);
        } else this.ui.mission(label, 'Müşteri aracını istiyor', 'İşaretli aracın yan kapısına yaklaş.');
        break;
      case 'departing':
        this.ui.mission(label, 'Müşteri ayrılıyor', current.bay ? 'Teslim tamamlandı.' : 'Teslim alma süresi doldu.');
        break;
    }
  }

  private syncMarker(): void {
    const { current } = this.customers;
    if (!current) return this.ui.mark('');

    const { vehicle, phase } = current;
    const { driving, near } = this.interaction;
    const status = statusMarkers[phase];
    let label: string;
    if (status || (!driving && !near && (phase === 'pickup' || phase === 'parking'))) {
      const { x, z } = vehicle.viewPose;
      this.markerPosition.set(x, vehicle.spec.height + layout.markers.roofClearance, z);
      label = status?.label ?? 'MÜŞTERİ ARACI';
    } else if (phase === 'pickup' && driving === vehicle && !this.customers.canHandoff(vehicle)) {
      this.markerPosition.set(layout.returnBay.x, layout.markers.returnBayHeight, layout.returnBay.z);
      label = 'GERİ TESLİM';
    } else return this.ui.mark('');

    const { x, y } = this.camera.project(this.markerPosition);
    this.ui.mark(label, x, y, status?.kind, this.customers.wait(current));
  }

  private onCustomerEvent(event: CustomerEvent): void {
    if (event.type === 'arrived') {
      this.audio.honk(event.vehicle);
    } else if (event.type === 'parked') {
      const detail = this.economy.level >= 2 ? qualityLabel(event.quality) + ' · ' + event.quality + '/100'
        : `${bayName(event.bay)} numaralı park yeri`;
      this.ui.flash('ok', 'Park tamamlandı', detail);
      this.audio.play('park');
    } else if (event.type === 'pickup') {
      this.ui.flash('notice', 'Araç istendi', `${event.vehicle.label} · ${bayName(event.bay)} numaralı park yeri`);
    } else if (event.type === 'paid') {
      const { receipt } = event;
      const net = receipt.fee + receipt.tip + receipt.extras - receipt.damage - receipt.compensation;
      const details = [receipt.xp + ' XP'];
      if (receipt.tip) details.push(dollars(receipt.tip) + ' bahşiş');
      if (receipt.extras) details.push(dollars(receipt.extras) + ' otomat');
      if (receipt.damage + receipt.compensation) details.push(dollars(receipt.damage + receipt.compensation) + ' masraf');
      if (this.economy.level > event.level) details.push('Seviye ' + this.economy.level);
      this.ui.flash('paid', (net >= 0 ? '+' : '') + net.toLocaleString('tr-TR'), details.join(' · '));
      this.audio.play('paid');
    } else if (event.type === 'lost') {
      this.ui.flash('notice', 'Müşteri ayrılıyor', 'Teslim alma süresi doldu.');
    }
    this.nextHudUpdate = 0;
  }

  private snapshot() {
    const gl = (this.app.graphicsDevice as WebglGraphicsDevice).gl;
    const renderer = gl.getExtension('WEBGL_debug_renderer_info');
    const { x, z } = this.player;
    const { canvas, settings } = this.ui;
    const { driving, near } = this.interaction;
    return {
      mode: this.mode, clock: this.customers.clock, backend: gl.getParameter(gl.VERSION) as string,
      environment: { time: this.world.environment.timeLabel, dayPart: this.world.environment.dayPart, weather: this.world.environment.weather },
      renderer: renderer ? gl.getParameter(renderer.UNMASKED_RENDERER_WEBGL) as string : null,
      width: canvas.width, height: canvas.height, pointerLocked: document.pointerLockElement === canvas,
      settings: { ...settings }, glError: gl.getError(), drawCalls: this.app.stats.drawCalls.total,
      player: { x, z, yaw: this.camera.yaw, pitch: this.camera.pitch },
      camera: this.camera.entity.getPosition().toArray(),
      driving: driving?.id ?? null, near: near?.id ?? null,
      vehicleView: driving ? { ...driving.viewPose } : null,
      money: this.economy.balance, xp: this.economy.xp, level: this.economy.level, day: this.economy.day,
      accepting: this.customers.accepting, assistantBusy: this.customers.assistantBusy,
      occupied: this.parking.occupied,
      headlightVehicle: this.vehicles.headlightVehicleId,
      bays: this.parking.bays.map(({ id, state, customer }) => ({ id, state, customer })),
      task: this.customers.current?.phase ?? null,
      gates: { entry: this.world.lot.entry.open, exit: this.world.lot.exit.open },
      jobs: this.customers.jobs.map(job => ({ id: job.id, phase: job.phase, bay: job.bay?.id ?? null,
        vehicle: job.vehicle.id, fit: job.fit, readyAt: job.readyAt, quality: job.service.quality, wait: this.customers.wait(job) })),
      vehicles: this.vehicles.all.filter(vehicle => vehicle.active).map(vehicle => ({ id: vehicle.id,
        asset: vehicle.spec.asset, label: vehicle.label, visual: vehicle.visual.snapshot(),
        headlights: vehicle.visual.headlightIntensity,
        x: vehicle.x, z: vehicle.z, yaw: vehicle.yaw, speed: vehicle.speed,
        halfLength: vehicle.box.halfLength })),
    };
  }
}
