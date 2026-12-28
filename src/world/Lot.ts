import { Entity, type GraphicsDevice, type StandardMaterial } from 'playcanvas';
import { layout } from '../config.ts';
import { approach, createBox, overlapsBox, overlapsCircle } from '../math.ts';
import type { BayState, ParkingManager } from '../parking/ParkingManager.ts';
import type { PlayerController } from '../player/PlayerController.ts';
import { canvasMaterial, displayText, type Palette } from './Art.ts';
import type { CollisionWorld } from './CollisionWorld.ts';
import { StaticMesh } from './StaticMesh.ts';

class Gate {
  private readonly arm = new Entity('Hinged barrier arm');
  private readonly guard;
  private readonly obstacle;
  private degrees = 0;

  constructor(device: GraphicsDevice, root: Entity, colors: Palette, private readonly collisions: CollisionWorld,
    x: number, z: number, private readonly sign: number, fixtures: StaticMesh) {
    const length = 4.91;
    const pivot = x - sign * 2.46;
    const receiver = x + sign * 2.48;
    this.guard = createBox(x, z, 2.76, 2.9);
    this.obstacle = collisions.addObstacle(x, z, length, 0.17, 0.77, 0.99);
    this.arm.setPosition(pivot, 0.88, z);
    root.addChild(this.arm);
    const batch = new StaticMesh(device, this.arm);
    batch.box(colors.cream, sign * length / 2, 0, 0, length, 0.12, 0.097);
    for (let index = 0; index < 8; index++) {
      batch.box(colors.rust, sign * (0.3 + index * 0.61), 0, 0, 0.28, 0.128, 0.103);
    }
    batch.finish();
    fixtures.box(colors.edge, pivot, 0.42, z, 0.33, 0.84, 0.39);
    fixtures.box(colors.accent, pivot, 0.68, z, 0.343, 0.24, 0.402);
    fixtures.box(colors.cream, pivot, 0.855, z, 0.145, 0.105, 0.16);
    fixtures.box(colors.edge, receiver, 0.38, z, 0.235, 0.76, 0.235);
    fixtures.box(colors.accent, receiver, 0.70, z, 0.25, 0.10, 0.25);
    collisions.addObstacle(pivot, z, 0.33, 0.39, 0, 0.9);
    collisions.addObstacle(receiver, z, 0.235, 0.235, 0, 0.77);
  }

  get open(): boolean { return !this.obstacle.enabled; }

  update(dt: number, requested: boolean, player: PlayerController | null): void {
    let held = false;
    if (this.degrees > 15 && !requested) {
      held = player !== null && overlapsCircle(this.guard, player.x, player.z, player.radius);
      if (!held) {
        for (const box of this.collisions.vehicles) {
          if (box.enabled && overlapsBox(this.guard, box)) {
            held = true;
            break;
          }
        }
      }
    }
    const next = approach(this.degrees, requested || held ? 86 : 0, dt * 132);
    if (next === this.degrees) return;
    this.degrees = next;
    this.arm.setLocalEulerAngles(0, 0, this.sign * this.degrees);
    this.obstacle.enabled = this.degrees < 76;
  }
}

interface BayLights { state: BayState; reserved: Entity; occupied: Entity }

export class Lot {
  readonly entry: Gate;
  readonly exit: Gate;
  private readonly lights: BayLights[] = [];

  constructor(private readonly device: GraphicsDevice, private readonly root: Entity, private readonly c: Palette,
    private readonly collisions: CollisionWorld) {
    this.buildSurface();
    const batch = new StaticMesh(device, root);
    this.fence(batch, -14.27, 13.62, -12.09, true);
    this.fence(batch, -11.92, 13.0, -14.28, false);
    this.fence(batch, -11.92, 13.0, 13.62, false);
    this.fence(batch, -14.28, -4.75, 13.0, true);
    this.fence(batch, 10.54, 13.62, 13.0, true);
    this.entry = new Gate(device, root, c, collisions, layout.entry.x, layout.entry.z, 1, batch);
    this.exit = new Gate(device, root, c, collisions, layout.exit.x, layout.exit.z, -1, batch);
    this.booth(batch);
    this.mainSign(batch);
    this.backSign(batch);
    batch.finish();
  }

  updateBays(parking: ParkingManager): void {
    for (let index = 0; index < this.lights.length; index++) {
      const box = this.lights[index];
      const state = parking.bays[index].state;
      if (box.state === state) continue;
      box.state = state;
      box.reserved.enabled = state === 'reserved';
      box.occupied.enabled = state === 'occupied';
    }
  }

  private buildSurface(): void {
    const { c, device } = this;
    const b = new StaticMesh(device, this.root);
    b.floor(c.asphalt, -0.37, -0.001, 1.28, 28.07, 29.15, 6.4, 6.63);
    b.floor(c.asphalt, layout.entry.x, 0.001, 16.4, 8.02, 3.08, 1.83, 0.7);
    b.floor(c.asphalt, layout.exit.x, 0.001, 16.4, 6.61, 3.08, 1.53, 0.7);
    for (const x of [-13.03, 12.84]) b.floor(c.amberPale, x, 0.005, 0.0, 0.092, 22.3);
    b.floor(c.amberPale, -10.3, 0.005, 11.14, 5.14, 0.09);
    b.floor(c.amberPale, 12.35, 0.005, 11.14, 1.5, 0.09);

    const reserve = this.lineGlow('Reserved gold', '#d39441', '#ffb54b');
    const occupied = this.lineGlow('Occupied sage', '#5b9470', '#94d7a6');
    for (const bay of layout.bays) {
      const left = bay.x - bay.halfWidth;
      const right = bay.x + bay.halfWidth;
      const near = bay.z + bay.halfLength;
      const far = bay.z - bay.halfLength;
      b.floor(c.white, left, 0.007, bay.z, 0.064, bay.halfLength * 2);
      b.floor(c.white, right, 0.007, bay.z, 0.064, bay.halfLength * 2);
      b.floor(c.white, bay.x, 0.007, far, bay.halfWidth * 2, 0.075);
      for (const offset of [-0.91, 0.91]) b.floor(c.white, bay.x + offset * 1.63, 0.007, near, 0.63, 0.075);
      b.box(c.edge, bay.x, 0.035, far + 0.22, 1.43, 0.068, 0.16);
      for (const offset of [-0.57, 0.57]) b.box(c.accent, bay.x + offset, 0.073, far + 0.22, 0.14, 0.012, 0.135, 0, false);

      const label = canvasMaterial(device, `Bay ${bay.id} pavement label`, 128, 128, ctx => {
        displayText(ctx, String(bay.id).padStart(2, '0'), 64, 56, 104, '#f3ead5e8', 'center', 800);
      }, { alpha: true });
      b.floor(label, bay.x, 0.012, near - 0.66, 0.92, 0.92);
      const reserved = this.lampLines(bay.x, bay.z, bay.halfWidth, bay.halfLength, reserve);
      const used = this.lampLines(bay.x, bay.z, bay.halfWidth, bay.halfLength, occupied);
      this.lights.push({ state: 'empty', reserved, occupied: used });
    }

    const { handoff } = layout;
    const hStart = handoff.z - handoff.halfLength;
    const hEnd = handoff.z + handoff.halfLength;
    for (let z = hStart + 0.35; z < hEnd; z += 0.71) {
      b.floor(c.accent, handoff.x - handoff.halfWidth, 0.008, z, 0.082, 0.43);
      b.floor(c.accent, handoff.x + handoff.halfWidth, 0.008, z, 0.082, 0.43);
    }
    for (const z of [hStart, hEnd]) b.floor(c.accent, handoff.x, 0.008, z, handoff.halfWidth * 2, 0.096);
    for (let x = handoff.x - 1.52; x <= handoff.x + 1.63; x += 0.355) b.floor(c.amberPale, x, 0.007, hEnd + 0.25, 0.13, 0.38, 1, 1, -0.45);
    b.floor(this.pavementText('TESLİM ALANI', '#f1bb63'), handoff.x, 0.012, hEnd + 0.81, 3.47, 0.69);
    b.floor(this.pavementText('GİRİŞ', '#d5ccb3'), layout.entry.x, 0.012, 15.03, 2.25, 0.68);
    b.floor(this.pavementText('ÇIKIŞ', '#d5ccb3'), layout.exit.x, 0.012, 10.45, 2.21, 0.67);
    this.arrow(b, c.white, layout.entry.x, 16.37, -1);
    this.arrow(b, c.white, layout.exit.x, 8.96, 1);

    for (let line = 0; line < 8; line++) b.floor(c.white, -4.1, 0.009, 11.2 + line * 0.55, 0.92, 0.21);
    for (const [x, z] of [[-12.4, -2.4], [11.15, 7.62], [-2.84, 12.11]]) {
      b.box(c.edge, x, 0.003, z, 0.48, 0.018, 0.36, 0, false);
      for (let slot = -0.18; slot < 0.19; slot += 0.07) b.floor(c.zinc, x + slot, 0.016, z, 0.018, 0.275);
    }
    b.finish();
  }

  private lineGlow(name: string, diffuse: string, glow: string): StandardMaterial {
    const material = canvasMaterial(this.device, name, 64, 64, ctx => {
      ctx.fillStyle = diffuse; ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = glow; ctx.fillRect(15, 0, 34, 64);
    }, { unlit: true });
    return material;
  }

  private lampLines(x: number, z: number, width: number, length: number, material: StandardMaterial): Entity {
    const entity = new Entity(material.name);
    const b = new StaticMesh(this.device, entity);
    b.floor(material, x - width, 0.014, z, 0.078, length * 2);
    b.floor(material, x + width, 0.014, z, 0.078, length * 2);
    b.floor(material, x, 0.014, z - length, width * 2, 0.09);
    b.finish();
    this.root.addChild(entity);
    entity.enabled = false;
    return entity;
  }

  private pavementText(text: string, color: string): StandardMaterial {
    return canvasMaterial(this.device, text, 512, 128, ctx => {
      displayText(ctx, text, 256, 55, 101, color, 'center', 800);
    }, { alpha: true });
  }

  private arrow(b: StaticMesh, color: StandardMaterial, x: number, z: number, direction: number): void {
    const wide = 0.39 * -direction;
    b.floor(color, x, 0.01, z, 0.106, 0.83);
    b.triangle(color, [x - wide, 0.01, z + 0.17 * direction], [x + wide, 0.01, z + 0.17 * direction],
      [x, 0.01, z + 0.72 * direction]);
  }

  private fence(b: StaticMesh, from: number, to: number, fixed: number, acrossX: boolean): void {
    const { c, collisions } = this;
    const length = to - from;
    const center = (from + to) / 2;
    const x = acrossX ? center : fixed;
    const z = acrossX ? fixed : center;
    const yaw = acrossX ? 0 : Math.PI / 2;
    const rearWall = acrossX && fixed < -10;
    const baseHeight = rearWall ? 0.73 : 0.31;
    b.box(c.stoneDark, x, baseHeight / 2, z, length, baseHeight, 0.37, yaw);
    b.box(c.stone, x, baseHeight, z, length, 0.07, 0.45, yaw);
    b.box(c.edge, x, baseHeight + 0.11, z, length, 0.046, 0.066, yaw);
    b.box(c.edge, x, baseHeight + 0.79, z, length, 0.065, 0.084, yaw);
    for (let p = from + 0.13; p < to; p += 0.266) {
      b.box(c.edge, acrossX ? p : fixed, baseHeight + 0.431, acrossX ? fixed : p, 0.036, 0.74, 0.044);
    }
    const number = Math.ceil(length / 4.5);
    for (let post = 0; post <= number; post++) {
      const p = from + post / number * length;
      const px = acrossX ? p : fixed;
      const pz = acrossX ? fixed : p;
      b.box(c.stone, px, (baseHeight + 0.83) / 2, pz, 0.34, baseHeight + 0.83, 0.34);
      b.box(c.concrete, px, baseHeight + 0.86, pz, 0.41, 0.071, 0.41);
    }
    collisions.addObstacle(x, z, acrossX ? length : 0.43, acrossX ? 0.43 : length, 0, baseHeight + 0.86);
  }

  private booth(b: StaticMesh): void {
    const { c, device } = this;
    const x = 3.43;
    const z = 12.08;
    b.box(c.curb, x, 0.064, z + 0.36, 3.67, 0.128, 5.64);
    b.floor(c.pavers, x, 0.13, z + 0.36, 3.52, 5.48, 0.85, 1.32);
    for (let stripe = 0; stripe < 12; stripe++) {
      const color = stripe % 2 === 0 ? c.accent : c.edge;
      const sz = z - 2.24 + stripe * 0.47;
      b.box(color, x + 1.84, 0.074, sz, 0.045, 0.115, 0.46, 0, false);
      b.box(color, x - 1.84, 0.074, sz, 0.045, 0.115, 0.46, 0, false);
    }
    b.box(c.edge, x, 0.23, z, 2.87, 0.23, 2.86);
    b.box(c.wood, x, 0.89, z, 2.65, 1.12, 2.56);
    b.box(c.frame, x, 2.0, z, 2.64, 1.29, 2.56);
    b.box(c.cream, x, 2.67, z, 2.79, 0.19, 2.74);
    b.box(c.frame, x, 2.91, z, 3.55, 0.27, 3.32);
    b.box(c.teal, x, 3.065, z, 3.63, 0.068, 3.41);
    b.box(c.roof, x, 3.112, z, 3.34, 0.056, 3.13);
    for (let seam = -1.44; seam < 1.50; seam += 0.37) b.box(c.zinc, x + seam, 3.146, z, 0.017, 0.03, 3.04);
    b.box(c.roof, x - 0.58, 3.24, z - 0.69, 0.63, 0.21, 0.54);
    b.box(c.zinc, x - 0.58, 3.366, z - 0.69, 0.72, 0.065, 0.65);

    for (let side = -1; side <= 1; side += 2) {
      b.sign(c.glass, x, 1.995, z + side * 1.293, 2.36, 1.06, side === 1 ? 0 : Math.PI);
      b.sign(c.glass, x + side * 1.333, 1.995, z, 2.29, 1.06, side * Math.PI / 2);
      b.box(c.frame, x, 1.997, z + side * 1.308, 0.066, 1.09, 0.077);
      b.box(c.frame, x + side * 1.349, 1.997, z, 0.075, 1.09, 0.063);
      b.box(c.zinc, x + side * 1.359, 1.443, z, 0.14, 0.068, 2.50);
      b.box(c.zinc, x, 1.443, z + side * 1.329, 2.60, 0.068, 0.13);
      for (let slat = -1.25, row = 0; slat <= 1.26; slat += 0.109, row++) {
        const lumber = row % 3 === 0 ? c.woodDark : row % 3 === 1 ? c.wood : c.woodLight;
        b.box(lumber, x + slat, 0.88, z + side * 1.297, 0.089, 1.04, 0.044);
        b.box(lumber, x + side * 1.337, 0.88, z + slat * 0.968, 0.044, 1.04, 0.088);
      }
    }
    this.collisions.addObstacle(x, z, 2.83, 2.78, 0, 3.17);
    const fascia = canvasMaterial(device, 'Booth fascia', 512, 96, ctx => {
      ctx.fillStyle = '#203739'; ctx.fillRect(0, 0, 512, 96);
      ctx.fillStyle = '#eeb452'; ctx.fillRect(0, 0, 14, 96);
      displayText(ctx, 'KARAKÖY  •  VALE', 256, 44, 61, '#f3e8ce', 'center', 800);
    });
    b.sign(fascia, x, 2.914, z + 1.668, 2.8, 0.271);
    b.sign(fascia, x, 2.914, z - 1.668, 2.8, 0.271, Math.PI);

    const terminalX = 4.78;
    const terminalZ = 10.0;
    b.box(c.edge, terminalX, 0.62, terminalZ, 0.19, 1.0, 0.21);
    b.box(c.accent, terminalX, 1.19, terminalZ, 0.37, 0.44, 0.44);
    b.box(c.frame, terminalX + 0.158, 1.246, terminalZ, 0.065, 0.22, 0.342);
    const screen = canvasMaterial(device, 'Pay kiosk screen', 256, 128, ctx => {
      ctx.fillStyle = '#16393b'; ctx.fillRect(0, 0, 256, 128);
      displayText(ctx, 'ÖDEME', 128, 50, 78, '#b9dec6', 'center');
      ctx.fillStyle = '#60ae96'; ctx.fillRect(37, 90, 182, 4);
    }, { unlit: true });
    b.sign(screen, terminalX + 0.195, 1.242, terminalZ, 0.306, 0.176, Math.PI / 2);
    this.collisions.addObstacle(terminalX, terminalZ, 0.38, 0.44, 0, 1.39);
    for (const bollardZ of [9.67, 14.64]) {
      b.box(c.edge, 2.1, 0.47, bollardZ, 0.128, 0.73, 0.128);
      b.box(c.accent, 2.1, 0.752, bollardZ, 0.132, 0.13, 0.132);
      this.collisions.addObstacle(2.1, bollardZ, 0.13, 0.13, 0, 0.84);
    }
  }

  private mainSign(b: StaticMesh): void {
    const x = 11.85;
    const z = 14.16;
    const { c, device } = this;
    for (const offset of [-0.65, 0.65]) {
      b.box(c.frame, x + offset, 1.73, z, 0.136, 3.46, 0.165);
      b.box(c.concrete, x + offset, 0.095, z, 0.36, 0.19, 0.40);
      this.collisions.addObstacle(x + offset, z, 0.2, 0.205, 0, 3.52);
    }
    b.box(c.frame, x, 3.485, z, 2.48, 1.47, 0.185);
    b.box(c.accent, x, 2.744, z, 2.48, 0.055, 0.19);
    const sign = canvasMaterial(device, 'Karaköy parking sign', 640, 384, ctx => {
      ctx.fillStyle = '#223439'; ctx.fillRect(0, 0, 640, 384);
      ctx.strokeStyle = '#dfc68b91'; ctx.lineWidth = 3; ctx.strokeRect(11, 11, 618, 362);
      ctx.fillStyle = '#edb34f'; ctx.fillRect(39, 54, 166, 178);
      displayText(ctx, 'P', 122, 126, 180, '#15242a', 'center', 800);
      displayText(ctx, 'KARAKÖY', 230, 111, 96, '#f7e8ce', 'left', 800);
      displayText(ctx, 'VALE OTOPARKI', 232, 197, 59, '#cfdbd2');
      ctx.fillStyle = '#dbaf5b88'; ctx.fillRect(39, 265, 562, 3);
      displayText(ctx, 'GİRİŞ', 95, 313, 50, '#ecc36f', 'center', 700);
      displayText(ctx, '←', 220, 310, 58, '#ecc36f', 'center');
      displayText(ctx, 'RIHTIM CD.', 599, 313, 46, '#e0ddcb', 'right');
    });
    b.sign(sign, x, 3.485, z + 0.097, 2.45, 1.442);
    b.sign(sign, x, 3.485, z - 0.097, 2.45, 1.442, Math.PI);
  }

  private backSign(b: StaticMesh): void {
    const { c, device } = this;
    const x = -1.28;
    const z = -11.64;
    const sign = canvasMaterial(device, 'Rear lot guidance', 768, 180, ctx => {
      ctx.fillStyle = '#e0ccb0'; ctx.fillRect(0, 0, 768, 180);
      ctx.fillStyle = '#a44d36'; ctx.fillRect(0, 0, 768, 13);
      displayText(ctx, 'VALE PARK ALANI', 384, 81, 110, '#284044', 'center', 800);
      displayText(ctx, '01     02     03     04     05     06', 384, 147, 40, '#845f4a', 'center');
    });
    b.box(c.frame, x, 2.06, z, 5.4, 1.24, 0.12);
    b.sign(sign, x, 2.06, z + 0.083, 5.34, 1.204);
    b.box(c.edge, x - 2.39, 1.30, z - 0.085, 0.10, 2.60, 0.12);
    b.box(c.edge, x + 2.39, 1.30, z - 0.085, 0.10, 2.60, 0.12);
  }
}
