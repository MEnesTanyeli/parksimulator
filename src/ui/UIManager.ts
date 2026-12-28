import { gameConfig, graphicsPresets, type GraphicsQuality, type ShadowQuality } from '../config.ts';
import { clamp } from '../math.ts';
import type { ParkingManager } from '../parking/ParkingManager.ts';
import type { VehicleController } from '../vehicles/VehicleController.ts';
import type { DayPart, Weather } from '../world/EnvironmentManager.ts';

export interface GraphicsSettings { quality: GraphicsQuality; shadows: ShadowQuality }
export type MarkerKind = 'guide' | 'arrival' | 'departure';
type Menu = 'intro' | 'pause' | 'play' | 'overlay';
type Toast = 'ok' | 'paid' | 'notice';

function get<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

function write(element: HTMLElement, value: string): void {
  if (element.textContent !== value) element.textContent = value;
}

const formatter = new Intl.NumberFormat('tr-TR');
const settingsKey = 'parking-empire-graphics-v1';

function readSettings(): GraphicsSettings {
  const fallback: GraphicsSettings = { quality: 'high', shadows: 'high' };
  try {
    const value = JSON.parse(localStorage.getItem(settingsKey) ?? 'null');
    if (!value || !['low', 'medium', 'high'].includes(value.quality) || !['off', 'soft', 'high'].includes(value.shadows)) return fallback;
    return { quality: value.quality, shadows: value.shadows };
  } catch {
    return fallback;
  }
}

export class UIManager {
  readonly canvas = get<HTMLCanvasElement>('viewport');
  readonly settings = readSettings();
  private readonly front = get('front');
  private readonly hud = get('hud');
  private readonly dialog = get('dialog');
  private readonly graphics = get('graphics');
  private readonly loading = get('loading');
  private readonly loadText = get('loading-text');
  private readonly bar = get('loading-progress');
  private readonly dialogTitle = get('dialog-title');
  private readonly pauseActions = get('pause-actions');
  private readonly balance = get('balance');
  private readonly occupied = get('occupied');
  private readonly total = get('total');
  private readonly worldTime = get('world-time');
  private readonly dayPart = get('day-part');
  private readonly weatherLabel = get('weather-label');
  private readonly weatherIcon = get('weather-icon');
  private readonly level = get('level');
  private readonly experience = get('experience');
  private readonly objectiveWait = get('objective-wait');
  private readonly tiles: HTMLElement[] = [];
  private readonly missionLabel = get('mission-label');
  private readonly missionTitle = get('mission-title');
  private readonly missionText = get('mission-text');
  private readonly prompt = get('prompt');
  private readonly promptText = get('prompt-text');
  private readonly marker = get('objective');
  private readonly markerText = get('objective-text');
  private readonly crosshair = get('crosshair');
  private readonly toast = get('toast');
  private readonly toastIcon = get('toast-icon');
  private readonly toastTitle = get('toast-title');
  private readonly toastText = get('toast-text');
  private readonly vehicleHud = get('vehicle-hud');
  private readonly speed = get('speed');
  private readonly gear = get('gear');
  private readonly speedFill = get('speed-fill');
  private readonly qualityButtons = Array.from(get('qualities').querySelectorAll('button'));
  private readonly shadowButtons = Array.from(get('shadows').querySelectorAll('button'));
  private lastSpeed = -1;
  private lastBalance = -1;
  private toastUntil = 0;
  private menu: Menu = 'intro';

  constructor() {
    get('retry').addEventListener('click', () => location.reload());
  }

  connect(start: () => void, resume: () => void, changeGraphics: () => void): void {
    get('start').addEventListener('click', start);
    get('resume').addEventListener('click', resume);
    get('menu-settings').addEventListener('click', () => this.openGraphics());
    get('pause-settings').addEventListener('click', () => this.openGraphics());
    get('settings-back').addEventListener('click', () => this.closeGraphics());
    for (const button of this.qualityButtons) {
      button.addEventListener('click', () => {
        this.settings.quality = button.dataset.quality as GraphicsQuality;
        this.settings.shadows = graphicsPresets[this.settings.quality].shadows;
        this.saveSettings();
        changeGraphics();
      });
    }
    for (const button of this.shadowButtons) {
      button.addEventListener('click', () => {
        this.settings.shadows = button.dataset.shadow as ShadowQuality;
        this.saveSettings();
        changeGraphics();
      });
    }
    this.dialog.addEventListener('keydown', event => {
      if (event.code === 'Escape' && !this.graphics.hidden) this.closeGraphics();
      if (event.code !== 'Tab') return;
      if (document.querySelector('dialog[open]')) return;
      const controls = this.dialog.querySelectorAll<HTMLButtonElement>(this.graphics.hidden ? '#pause-actions button' : '#graphics button');
      const first = controls[0];
      const last = controls[controls.length - 1];
      if ((event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    });
    this.syncSettings();
  }

  createSlots(count: number): void {
    write(this.total, `/ ${count}`);
    const bar = get('stall-status');
    for (let index = 0; index < count; index++) {
      const tile = document.createElement('i');
      bar.append(tile);
      this.tiles.push(tile);
    }
  }

  continueLabel(): void {
    get('start').firstChild!.textContent = 'İşletmeye devam et ';
  }

  progress(fraction: number, status: string): void {
    this.bar.style.transform = `scaleX(${fraction.toFixed(3)})`;
    write(this.loadText, status);
  }

  fail(message: string): void {
    this.loading.hidden = false;
    this.loading.setAttribute('role', 'alert');
    this.dialog.hidden = true;
    this.front.hidden = true;
    this.hud.hidden = true;
    this.bar.parentElement!.hidden = true;
    write(this.loadText, message);
    get('retry').hidden = false;
  }

  show(menu: Menu): void {
    this.menu = menu;
    this.loading.hidden = true;
    this.front.hidden = menu !== 'intro';
    this.front.inert = false;
    this.hud.hidden = menu !== 'play';
    this.graphics.hidden = true;
    this.dialog.hidden = menu !== 'pause';
    this.pauseActions.hidden = menu !== 'pause';
    if (menu === 'pause') {
      write(this.dialogTitle, 'Duraklatıldı');
      get('resume').focus();
    }
  }

  economy(money: number, parking: ParkingManager): void {
    if (money !== this.lastBalance) {
      this.lastBalance = money;
      write(this.balance, formatter.format(money));
    }
    write(this.occupied, String(parking.occupied));
    for (let index = 0; index < this.tiles.length; index++) {
      const state = parking.bays[index].state;
      if (this.tiles[index].dataset.state !== state) this.tiles[index].dataset.state = state;
    }
  }

  environment(time: string, dayPart: DayPart, weather: Weather): void {
    write(this.worldTime, time);
    write(this.dayPart, dayPart === 'morning' ? 'SABAH' : dayPart === 'noon' ? 'ÖĞLEN' : 'AKŞAM');
    write(this.weatherLabel, weather === 'rainy' ? 'YAĞMURLU' : 'GÜNEŞLİ');
    if (this.hud.dataset.weather !== weather) this.hud.dataset.weather = weather;
    if (this.weatherIcon.dataset.weather !== weather) this.weatherIcon.dataset.weather = weather;
  }

  progression(level: number, xp: number): void {
    write(this.level, String(level));
    const next = gameConfig.progression.xpThresholds[level];
    write(this.experience, next === undefined ? formatter.format(xp) + ' XP' : formatter.format(xp) + ' / ' + formatter.format(next) + ' XP');
  }

  mission(label: string, title: string, description: string): void {
    write(this.missionLabel, label);
    write(this.missionTitle, title);
    write(this.missionText, description);
  }

  interaction(text: string, driving: boolean): void {
    this.prompt.hidden = !text;
    write(this.promptText, text);
    this.crosshair.hidden = driving;
  }

  vehicle(vehicle: VehicleController | null): void {
    this.vehicleHud.hidden = !vehicle;
    if (!vehicle) return;
    const speed = Math.round(Math.abs(vehicle.speed * 3.6));
    if (speed !== this.lastSpeed) {
      this.lastSpeed = speed;
      write(this.speed, String(speed).padStart(2, '0'));
      this.speedFill.style.transform = `scaleX(${clamp(speed / (vehicle.spec.maxSpeed * 3.6), 0, 1)})`;
    }
    write(this.gear, vehicle.speed < -0.1 ? 'R' : vehicle.speed > 0.1 ? 'D' : 'N');
  }

  mark(label: string, x = 0, y = 0, kind: MarkerKind = 'guide', wait?: { elapsed: number; limit: number }): void {
    this.marker.hidden = !label;
    if (!label) return;
    this.objectiveWait.hidden = !wait;
    if (wait) {
      const remaining = Math.max(0, wait.limit - wait.elapsed);
      write(this.objectiveWait, remaining > 0 ? Math.ceil(remaining) + ' sn' : 'Gecikti');
      this.objectiveWait.dataset.urgent = String(remaining <= 5);
    }
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    const inset = Math.min(72, width * 0.5);
    const lx = clamp(x, inset, width - inset);
    const ly = clamp(y, Math.min(186, height * 0.40), height - Math.min(120, height * 0.25));
    let side = '';
    if (x < lx) side = 'left';
    else if (x > lx) side = 'right';
    else if (y < ly) side = 'top';
    else if (y > ly) side = 'bottom';
    if (this.marker.dataset.side !== side) this.marker.dataset.side = side;
    if (this.marker.dataset.kind !== kind) this.marker.dataset.kind = kind;
    const anchorY = side ? '-50%' : '-100%';
    this.marker.style.transform = `translate3d(${Math.round(lx)}px,${Math.round(ly)}px,0) translate(-50%,${anchorY})`;
    write(this.markerText, label);
  }

  flash(kind: Toast, title: string, text = ''): void {
    this.toast.dataset.kind = kind;
    write(this.toastIcon, kind === 'ok' ? '✓' : kind === 'paid' ? '+' : '•');
    write(this.toastTitle, title);
    write(this.toastText, text);
    this.toastUntil = performance.now() + (kind === 'notice' ? 2100 : 3400);
    this.toast.hidden = false;
  }

  expireToast(now: number): void {
    if (!this.toast.hidden && now >= this.toastUntil) this.toast.hidden = true;
  }

  private openGraphics(): void {
    this.front.inert = true;
    this.dialog.hidden = false;
    this.graphics.hidden = false;
    this.pauseActions.hidden = true;
    write(this.dialogTitle, 'Grafik ayarları');
    (this.qualityButtons.find(button => button.dataset.quality === this.settings.quality) ?? this.qualityButtons[0]).focus();
  }

  private closeGraphics(): void {
    this.show(this.menu);
    if (this.menu === 'intro') get('menu-settings').focus();
    else get('pause-settings').focus();
  }

  private saveSettings(): void {
    try { localStorage.setItem(settingsKey, JSON.stringify(this.settings)); } catch { /* The active setting still applies. */ }
    this.syncSettings();
  }

  private syncSettings(): void {
    for (const button of this.qualityButtons) button.setAttribute('aria-pressed', String(button.dataset.quality === this.settings.quality));
    for (const button of this.shadowButtons) button.setAttribute('aria-pressed', String(button.dataset.shadow === this.settings.shadows));
  }
}
