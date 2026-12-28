import { FILLMODE_NONE, RESOLUTION_FIXED, Vec3, type AppBase, type WebglGraphicsDevice } from 'playcanvas';
import { gameConfig, graphicsPresets, layout } from './config.ts';
import type { AssetManager } from './assets/AssetManager.ts';
import { FeedbackAudio } from './audio/FeedbackAudio.ts';
import { CustomerManager, type CustomerEvent } from './customers/CustomerManager.ts';
import { EconomyManager } from './customers/EconomyManager.ts';
import { ParkingManager } from './parking/ParkingManager.ts';
import { CameraController } from './player/CameraController.ts';
import { DesktopInput } from './player/Input.ts';
import { InteractionManager } from './player/InteractionManager.ts';
import { PlayerController } from './player/PlayerController.ts';
import type { UIManager } from './ui/UIManager.ts';
import { VehicleManager } from './vehicles/VehicleManager.ts';
import { WorldManager } from './world/WorldManager.ts';

type Mode = 'intro' | 'play' | 'pause' | 'error';

const bayName = (id: number) => String(id).padStart(2, '0');

export class GameCore {
  private readonly world: WorldManager;
  private readonly player: PlayerController;
  private readonly vehicles: VehicleManager;
  private readonly camera: CameraController;
  private readonly customers: CustomerManager;
  private readonly interaction: InteractionManager;
  private readonly input: DesktopInput;
  private readonly parking = new ParkingManager();
  private readonly economy = new EconomyManager();
  private readonly audio = new FeedbackAudio();
  private readonly markerPosition = new Vec3();
  private mode: Mode = 'intro';
  private accumulator = 0;
  private nextHudUpdate = 0;

  constructor(private readonly app: AppBase, assets: AssetManager, private readonly ui: UIManager) {
    this.world = new WorldManager(app, assets);
    this.vehicles = new VehicleManager(this.world.root, assets, this.world.collisions, this.world.contactShadow);
    this.player = new PlayerController(this.world.collisions);
    this.camera = new CameraController(app, ui.canvas, this.world.collisions);
    this.customers = new CustomerManager(this.vehicles, this.parking, this.economy, event => this.onCustomerEvent(event));
    this.interaction = new InteractionManager(this.player, this.world, this.customers, this.camera, text => this.ui.flash('notice', text));
    this.input = new DesktopInput(ui.canvas, () => this.pause());
    this.vehicles.showMenuVehicles();
    this.ui.createSlots(this.parking.bays.length);
    this.ui.connect(() => this.play(), () => this.play(), () => this.applyGraphics());
    app.setCanvasFillMode(FILLMODE_NONE);
    window.addEventListener('resize', () => this.resize());
    this.applyGraphics();

    app.on('update', (dt: number) => this.update(dt));
    app.once('frameend', () => this.ui.show('intro'));
    ui.canvas.addEventListener('webglcontextlost', () => {
      this.mode = 'error';
      this.input.release();
      this.ui.fail('Grafik bağlantısı kesildi. Sahneyi yeniden yükle.');
    });

    if (new URLSearchParams(location.search).has('test')) {
      Object.defineProperty(window, '__parkingTest', { value: () => this.snapshot() });
    }
  }

  private play(): void {
    if (this.mode === 'error' || this.mode === 'play') return;
    if (this.mode === 'intro') this.vehicles.hideMenuVehicles();
    this.mode = 'play';
    this.app.autoRender = true;
    this.ui.show('play');
    this.nextHudUpdate = 0;
    this.input.enabled = true;
    this.input.capture();
    this.audio.unlock();
  }

  private pause(): void {
    if (this.mode !== 'play') return;
    this.mode = 'pause';
    this.input.release();
    this.ui.show('pause');
    this.app.autoRender = false;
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
    const driving = this.interaction.driving;
    while (this.accumulator >= step) {
      this.vehicles.beginStep();
      if (!driving) this.player.update(step, this.input, this.camera.yaw);
      else if (this.customers.canDrive(driving)) driving.drive(step, this.input);
      this.world.update(step, this.customers, driving ? null : this.player);
      this.customers.update(step, driving ? null : this.player, driving);
      this.accumulator -= step;
    }
    this.vehicles.syncView(this.accumulator / step);
    this.camera.update(frameDt, this.input, this.player, driving);
    this.interaction.refresh();
    this.world.refresh(this.parking);
    this.ui.interaction(this.interaction.prompt, driving !== null);
    this.ui.vehicle(driving);
    this.syncMarker();
    const now = performance.now();
    this.ui.expireToast(now);
    if (now >= this.nextHudUpdate) {
      this.nextHudUpdate = now + 105;
      this.syncHud();
    }
  }

  private syncHud(): void {
    this.ui.economy(this.economy.balance, this.parking);
    const { current } = this.customers;
    const { driving } = this.interaction;
    if (driving && !this.customers.canDrive(driving)) {
      this.ui.mission('PARK TAMAMLANDI', 'Park tamamlandı', 'Vale görevine dönmek için araçtan in.');
      return;
    }
    if (!current) {
      const waiting = this.customers.jobs.find(job => job.phase === 'parked');
      if (waiting) {
        const seconds = Math.max(0, Math.ceil(waiting.readyAt - this.customers.clock));
        const suffix = seconds ? ` · ${seconds} sn` : '';
        this.ui.mission(`MÜŞTERİ ${bayName(waiting.id)}${suffix}`, 'Müşteri bekleniyor', 'Aracın geri istenmesini bekle.');
      } else {
        this.ui.mission('VALE GÖREVİ', 'Müşteri bekleniyor', 'Gelen araç teslim alanında duracak.');
      }
      return;
    }

    const label = `MÜŞTERİ ${bayName(current.id)} · ${current.vehicle.spec.label.toLocaleUpperCase('tr-TR')}`;
    const bay = bayName(current.bay.id);
    switch (current.phase) {
      case 'arriving': this.ui.mission(label, 'Müşteri yolda', 'Teslim şeridini açık tut.'); break;
      case 'dropoff': this.ui.mission(label, 'Aracı teslim al', 'Aracın yan kapısına yaklaş.'); break;
      case 'parking': {
        let help = `Önerilen yer ${bay}. Çizgilerin içinde dur.`;
        if (current.fit === 'angle' && Math.abs(current.vehicle.speed) < 0.7) help = 'Aracı park çizgilerine paralel hizala.';
        else if (current.fit === 'outside' && Math.abs(current.vehicle.speed) < 0.7) help = 'Aracı çizgilerin içine al.';
        else if (current.fit === 'moving' && Math.abs(current.vehicle.speed) < 1.6) help = 'Parkı onaylamak için tamamen dur.';
        this.ui.mission(label, 'Aracı park et', help);
        break;
      }
      case 'pickup':
        if (driving) this.ui.mission(label, 'Aracı geri teslim et', 'Sarı alanda çizgilere paralel dur ve E tuşuna bas.');
        else this.ui.mission(label, 'Müşteri aracını istiyor', `${bay} numaralı yerdeki araca git.`);
        break;
      case 'departing': this.ui.mission(label, 'Müşteri ayrılıyor', 'Teslim tamamlandı.'); break;
    }
  }

  private syncMarker(): void {
    const { current } = this.customers;
    const { driving, near } = this.interaction;
    if (!current || near || (driving && !this.customers.canDrive(driving))) {
      this.ui.mark('');
      return;
    }
    let label = '';
    const { vehicle } = current;
    if (current.phase === 'dropoff' || ((current.phase === 'pickup' || current.phase === 'parking') && !driving)) {
      this.markerPosition.set(vehicle.x, vehicle.spec.height + 0.42, vehicle.z);
      label = current.phase === 'pickup' ? `PARK ${bayName(current.bay.id)}` : 'MÜŞTERİ ARACI';
    } else if (current.phase === 'parking' && driving) {
      this.markerPosition.set(current.bay.x, 0.36, current.bay.z);
      label = `PARK ${bayName(current.bay.id)}`;
    } else if (current.phase === 'pickup' && driving && !this.customers.canHandoff(vehicle)) {
      this.markerPosition.set(layout.handoff.x, 0.45, layout.handoff.z);
      label = 'TESLİM ALANI';
    }
    if (label) {
      const visible = this.camera.project(this.markerPosition);
      this.ui.mark(label, this.camera.screenPoint.x, this.camera.screenPoint.y, visible);
    } else this.ui.mark('');
  }

  private onCustomerEvent(event: CustomerEvent): void {
    if (event.type === 'parked') {
      this.ui.flash('ok', 'Park tamamlandı', `${bayName(event.bay)} numaralı park yeri`);
      this.audio.play('park');
    } else if (event.type === 'pickup') {
      this.ui.flash('notice', 'Araç istendi', `${bayName(event.bay)} numaralı park yeri`);
    } else {
      this.ui.flash('paid', `+${event.amount}`, 'Teslim ücreti alındı');
      this.audio.play('paid');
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
      renderer: renderer ? gl.getParameter(renderer.UNMASKED_RENDERER_WEBGL) as string : null,
      width: canvas.width, height: canvas.height, pointerLocked: document.pointerLockElement === canvas,
      settings: { ...settings }, glError: gl.getError(), drawCalls: this.app.stats.drawCalls.total,
      player: { x, z, yaw: this.camera.yaw, pitch: this.camera.pitch },
      camera: this.camera.entity.getPosition().toArray(),
      driving: driving?.id ?? null, near: near?.id ?? null,
      vehicleView: driving ? { ...driving.viewPose } : null,
      money: this.economy.balance, occupied: this.parking.occupied,
      bays: this.parking.bays.map(({ id, state, customer }) => ({ id, state, customer })),
      task: this.customers.current?.phase ?? null,
      gates: { entry: this.world.lot.entry.open, exit: this.world.lot.exit.open },
      jobs: this.customers.jobs.map(job => ({ id: job.id, phase: job.phase, bay: job.bay.id,
        vehicle: job.vehicle.id, fit: job.fit, readyAt: job.readyAt })),
      vehicles: this.vehicles.all.filter(vehicle => vehicle.active).map(vehicle => ({ id: vehicle.id,
        asset: vehicle.spec.asset, x: vehicle.x, z: vehicle.z, yaw: vehicle.yaw, speed: vehicle.speed })),
    };
  }
}
