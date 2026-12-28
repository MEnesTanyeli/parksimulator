import { Entity, type GraphicsDevice } from 'playcanvas';
import type { AssetManager, ModelName } from '../assets/AssetManager.ts';
import { canvasMaterial, displayText, seededRandom, type Palette } from './Art.ts';
import type { CollisionWorld } from './CollisionWorld.ts';
import { StaticMesh } from './StaticMesh.ts';

type Point = readonly [number, number];

export class District {
  readonly details = new Entity('Small street and garden details');
  private readonly random = seededRandom(38);

  constructor(private readonly device: GraphicsDevice, private readonly root: Entity,
    private readonly assets: AssetManager, private readonly colors: Palette, private readonly collisions: CollisionWorld) {
    root.addChild(this.details);
  }

  model(name: ModelName, x: number, y: number, z: number, scale: number | readonly [number, number, number],
    yaw = 0, casts = true, detail = false): Entity {
    const entity = this.assets.model(name);
    entity.setLocalPosition(x, y, z);
    entity.setLocalEulerAngles(0, yaw, 0);
    if (typeof scale === 'number') entity.setLocalScale(scale, scale, scale);
    else entity.setLocalScale(...scale);
    if (!casts) for (const render of entity.findComponents('render')) render.castShadows = false;
    (detail ? this.details : this.root).addChild(entity);
    return entity;
  }

  build(): void {
    this.street();
    this.blocks();
    this.depot();
    this.landscape();
  }

  private street(): void {
    const b = new StaticMesh(this.device, this.root);
    const c = this.colors;
    b.floor(c.stoneDark, 0, -0.085, 0, 268, 268);
    b.floor(c.road, 0, 0, 21.85, 122, 8.28, 25, 1.7);
    b.floor(c.road, -40.8, -0.008, 5.1, 8.55, 48, 2, 11);
    b.floor(c.road, 42.2, -0.008, 9.1, 7.8, 47, 2, 11);
    this.sidewalk(b, 0, 28.1, 85, 4.15);
    this.sidewalk(b, -22.8, 16.25, 32.6, 3.04);
    this.sidewalk(b, 3.54, 16.25, 2.55, 3.04);
    this.sidewalk(b, 25.2, 16.25, 24.3, 3.04);
    this.sidewalk(b, -0.7, -14.1, 59, 3.35);

    for (let x = -57; x <= 59; x += 4.75) b.floor(c.white, x, 0.009, 21.72, 2.08, 0.082);
    for (let x = -11.65; x < 2.8; x += 0.52) b.floor(c.white, x, 0.01, 16.75, 0.24, 1.43);
    for (let z = 18.25; z < 25.8; z += 0.66) b.floor(c.white, 15.95, 0.012, z, 2.45, 0.245);
    b.floor(c.amberPale, -24, 0.009, 17.91, 28, 0.092);
    b.floor(c.amberPale, 25, 0.009, 17.91, 22, 0.092);
    b.floor(c.white, -1.0, 0.009, 17.65, 3.38, 0.115);
    for (const x of [-30, -7.5, 14.12, 30.5]) {
      b.box(c.edge, x, 0.009, 18.05, 0.65, 0.018, 0.38, 0, false);
      for (let slot = -0.24; slot <= 0.25; slot += 0.08) b.floor(c.zinc, x + slot, 0.02, 18.05, 0.024, 0.31);
    }

    const lamps: readonly Point[] = [[-23.2, 16.05], [-10.9, 16.05], [12.77, 15.64], [29.5, 16.05],
      [-21, 27.38], [-3.85, 27.38], [15.4, 27.38], [29, 27.38]];
    for (const [x, z] of lamps) {
      this.model('roads/light-curved', x, 0.15, z, 7.9, z > 20 ? 0 : 180);
      b.box(c.concrete, x, 0.215, z, 0.47, 0.15, 0.47);
      if (z < 18) this.collisions.addObstacle(x, z, 0.38, 0.38, 0, 5.4);
    }
    b.box(c.edge, 15.37, 1.13, 16.0, 0.075, 2.18, 0.075);
    b.box(c.teal, 15.37, 2.13, 16.02, 1.17, 0.32, 0.078);
    b.sign(canvasMaterial(this.device, 'Rıhtım Caddesi plaque', 384, 104, ctx => {
      ctx.fillStyle = '#1c4c52'; ctx.fillRect(0, 0, 384, 104);
      ctx.strokeStyle = '#c0cbb4'; ctx.lineWidth = 4; ctx.strokeRect(7, 7, 370, 90);
      displayText(ctx, 'RIHTIM CADDESİ', 192, 48, 56, '#ece4c9', 'center');
    }), 15.37, 2.13, 16.062, 1.16, 0.315);
    this.bench(b, -8.9, 15.7);
    this.bench(b, 16.65, 27.4);
    this.model('roads/dumpster', -17.0, 0.14, -11.7, 5.3, 38, true);
    b.finish();
  }

  private sidewalk(b: StaticMesh, x: number, z: number, width: number, depth: number): void {
    const c = this.colors;
    b.box(c.curb, x, 0.055, z, width, 0.11, depth, 0, false);
    b.floor(c.pavers, x, 0.115, z, width - 0.17, depth - 0.15, width / 4.1, depth / 4.1);
  }

  private bench(b: StaticMesh, x: number, z: number): void {
    const c = this.colors;
    for (const offset of [-0.63, 0.63]) {
      b.box(c.edge, x + offset, 0.32, z, 0.085, 0.48, 0.41);
      b.box(c.edge, x + offset, 0.69, z - 0.22, 0.064, 0.54, 0.08);
    }
    for (let slat = 0; slat < 4; slat++) b.box(c.woodLight, x, 0.52, z - 0.182 + slat * 0.12, 1.73, 0.065, 0.092);
    for (let slat = 0; slat < 3; slat++) b.box(c.wood, x, 0.66 + slat * 0.11, z - 0.245, 1.73, 0.086, 0.064);
  }

  private blocks(): void {
    const b = new StaticMesh(this.device, this.root);
    const c = this.colors;
    b.floor(c.pavers, 0, -0.003, -22, 91, 17.6, 20, 4);
    b.floor(c.pavers, 0, -0.003, 35.6, 99, 11.6, 22, 3);
    b.floor(c.pavers, 48.28, 0.063, 5.17, 4.1, 24.15, 1, 5.9);
    this.model('commercial/building-e', -24, 0.02, -19.6, [7.25, 8.3, 7.3], 0);
    this.model('commercial/building-h', -13.56, 0.02, -19.8, [8.05, 7.25, 7.35], 0);
    this.model('commercial/building-a', -5.5, 0.02, -20, [8.5, 8.7, 8.8], 0);
    this.model('commercial/building-c', 3.1, 0.02, -19.4, [8.85, 7.65, 6.28], 0);
    this.model('commercial/building-k', 15.27, 0.02, -21.5, [6.7, 7.95, 9.4], 0);
    this.model('commercial/building-f', 28.7, 0.02, -20, [9.4, 9.7, 8.6], 0);
    this.model('commercial/building-c', 31.9, 0.025, -5.1, [7.3, 8.0, 8.8], -90);
    this.model('industrial/building-r', -26.5, 0.02, -3.1, [5.55, 7.4, 8.9], 90);
    this.model('commercial/building-e', -28.9, 0.075, 34.55, [8.8, 7.2, 9.3], 180);
    this.model('commercial/building-k', -13.4, 0.075, 35.6, [6.6, 7.55, 10.35], 180);
    this.model('commercial/building-a', -1.15, 0.075, 34.3, [9.2, 6.9, 8.1], 180);
    this.model('commercial/building-h', 9.48, 0.075, 34.9, [9.35, 7.85, 9.7], 180);
    this.model('commercial/building-e', 24.23, 0.075, 35.05, [9.2, 10.1, 9.5], 180);
    this.model('commercial/building-h', 53.55, 0.04, -0.7, [9.5, 7.55, 9.1], -90, false);
    this.model('commercial/building-e', 54.25, 0.04, 11.1, [6.65, 8.75, 9.7], -90, false);
    this.model('industrial/water-tower', -40.4, 0.03, -28.0, 5.1, 23, false);
    const skyline: readonly (readonly [number, number, number, number])[] = [
      [-52, -43, 10.3, 8.3], [-32.2, -37.5, 6.1, 5.45], [-12, -43, 9.65, 7.05],
      [3.9, -44.4, 7.65, 5.45], [27.5, -47.3, 9.3, 7.45], [43.8, -35.3, 8.4, 6.4],
    ];
    for (const [x, z, size, height] of skyline) {
      this.model('commercial/building-skyscraper-a', x, -0.03, z, [size, height, size], 0, false);
    }
    this.model('commercial/building-f', -37.8, -0.02, 32.6, [7.7, 11.5, 8.8], 180, false);

    const cafe = canvasMaterial(this.device, 'Rıhtım coffee shop', 512, 96, ctx => {
      ctx.fillStyle = '#374d43'; ctx.fillRect(0, 0, 512, 96);
      ctx.strokeStyle = '#e0ba766e'; ctx.lineWidth = 2; ctx.strokeRect(8, 8, 496, 80);
      displayText(ctx, 'RIHTIM KAHVESİ', 256, 44, 62, '#eddfbc', 'center', 800);
    });
    b.box(c.teal, 3.07, 2.73, -15.95, 5.35, 0.66, 0.16);
    b.sign(cafe, 3.07, 2.73, -15.866, 5.24, 0.62);
    b.box(c.stoneDark, 3.07, 1.05, -15.87, 5.35, 2.02, 0.27);
    for (const storefront of [1.4, 4.75]) {
      b.box(c.frame, storefront, 1.21, -15.72, 1.62, 1.57, 0.09);
      b.sign(c.glass, storefront, 1.21, -15.672, 1.52, 1.47);
      b.box(c.woodDark, storefront, 1.20, -15.65, 0.045, 1.54, 0.075);
      b.box(c.woodDark, storefront, 1.46, -15.65, 1.61, 0.05, 0.075);
      b.box(c.cream, storefront, 0.42, -15.61, 1.68, 0.095, 0.19);
    }
    b.box(c.frame, 3.07, 1.08, -15.71, 1.24, 1.98, 0.115);
    b.sign(c.glass, 3.07, 1.30, -15.65, 1.06, 1.35);
    b.box(c.woodLight, 3.49, 1.11, -15.62, 0.051, 0.25, 0.066);
    for (let stripe = 0; stripe < 13; stripe++) {
      const fabric = stripe % 2 === 0 ? c.cream : c.rust;
      b.box(fabric, 0.53 + stripe * 0.421, 2.21, -15.38, 0.42, 0.075, 1.14);
      b.box(fabric, 0.53 + stripe * 0.421, 2.13, -14.81, 0.42, 0.225, 0.055);
    }
    b.finish();
  }

  private depot(): void {
    const b = new StaticMesh(this.device, this.root);
    const c = this.colors;
    const x = 22.4;
    const z = 0.35;
    b.floor(c.pavers, 21.2, 0.057, 0.65, 15.05, 22.5, 3.66, 5.48);
    b.box(c.stoneDark, x, 0.29, z, 6.70, 0.55, 11.7);
    b.box(c.brick, x, 3.34, z, 6.64, 5.7, 11.54, 0, true, 2.55);
    b.box(c.stone, x, 3.57, z, 6.76, 0.15, 11.65);
    b.box(c.stone, x, 5.91, z, 6.86, 0.20, 11.76);
    b.box(c.roof, x, 6.24, z, 7.0, 0.17, 11.88);
    b.box(c.frame, x, 6.36, z, 6.76, 0.14, 11.6);
    b.box(c.brick, x + 0.95, 6.81, z - 3.95, 0.69, 1.02, 0.79);
    b.box(c.stoneDark, x + 0.95, 7.33, z - 3.95, 0.89, 0.16, 0.98);

    const face = x - 3.334;
    for (const storey of [2.14, 4.75]) {
      for (const offset of [-4.34, -2.17, 0, 2.17, 4.34]) {
        const az = z + offset;
        b.box(c.stone, face, storey, az, 0.16, 1.58, 1.55);
        b.box(c.frame, face - 0.089, storey, az, 0.095, 1.29, 1.24);
        b.sign(c.glass, face - 0.139, storey, az, 1.13, 1.20, -Math.PI / 2);
        b.box(c.edge, face - 0.148, storey, az, 0.056, 1.25, 0.041);
        b.box(c.edge, face - 0.148, storey + 0.18, az, 0.056, 0.04, 1.16);
        b.box(c.concrete, face - 0.078, storey - 0.78, az, 0.29, 0.104, 1.65);
      }
    }
    b.box(c.frame, face - 0.22, 1.03, z + 2.16, 0.25, 1.97, 1.52);
    b.sign(c.glass, face - 0.348, 1.17, z + 2.16, 1.20, 1.49, -Math.PI / 2);
    b.box(c.zinc, face - 0.526, 0.11, z + 2.16, 0.69, 0.21, 1.81);
    b.box(c.frame, face - 0.65, 2.49, z + 2.16, 1.38, 0.12, 2.15);
    b.box(c.zinc, face - 1.32, 2.43, z + 2.16, 0.064, 0.16, 2.15);
    for (const offset of [-0.90, 0.90]) {
      b.box(c.edge, face - 0.73, 2.58, z + 2.16 + offset, 1.06, 0.057, 0.052);
    }
    const enamel = canvasMaterial(this.device, 'Rıhtım depot sign', 512, 144, ctx => {
      ctx.fillStyle = '#25464a'; ctx.fillRect(0, 0, 512, 144);
      ctx.strokeStyle = '#d8bf88'; ctx.lineWidth = 3; ctx.strokeRect(9, 9, 494, 126);
      displayText(ctx, 'RIHTIM DEPOSU', 256, 63, 85, '#eee4c8', 'center', 800);
      displayText(ctx, 'KARAKÖY', 256, 114, 32, '#d2b475', 'center');
    });
    b.box(c.edge, x, 3.06, z + 5.85, 4.42, 0.94, 0.12);
    b.sign(enamel, x, 3.06, z + 5.912, 4.37, 0.9);
    b.box(c.zinc, x - 1.85, 1.02, z + 5.82, 1.93, 2.02, 0.125);
    for (let seam = 0.2; seam < 2.0; seam += 0.107) b.box(c.edge, x - 1.85, seam, z + 5.898, 1.85, 0.018, 0.021);
    b.box(c.stone, x + 1.28, 1.45, z + 5.85, 1.53, 1.60, 0.16);
    b.sign(c.glass, x + 1.28, 1.45, z + 5.933, 1.37, 1.39);
    for (const offset of [-0.39, 0.38]) b.box(c.edge, x + 1.28 + offset, 1.45, z + 5.94, 0.042, 1.44, 0.06);
    b.finish();
    this.collisions.addObstacle(x, z, 6.72, 11.73, 0, 6.5);
  }

  private landscape(): void {
    const b = new StaticMesh(this.device, this.root);
    const c = this.colors;
    const trees: readonly (readonly [ModelName, number, number, number, number])[] = [
      ['trees/CommonTree_1', -12.5, 10.0, 0.76, 0.36], ['trees/CommonTree_5_Autumn', -8.55, 13.38, 0.69, 0.24],
      ['trees/CommonTree_5', 11.77, -8.8, 0.74, 0.26], ['trees/CommonTree_1', 12.76, 4.35, 0.52, 0.31],
      ['trees/CommonTree_1', 18.45, -10.9, 0.82, 0.13], ['trees/CommonTree_5_Autumn', -17.7, -13.27, 0.74, 0.15],
      ['trees/CommonTree_5', -1.25, -14.2, 0.64, 0.2], ['trees/CommonTree_5_Autumn', 9.35, -14.13, 0.73, 0.15],
      ['trees/CommonTree_1', 21.05, 15.91, 0.59, 0.12], ['trees/CommonTree_5', -28.4, 15.65, 0.68, 0.16],
      ['trees/CommonTree_5_Autumn', -16.35, 28.15, 0.68, 0.17], ['trees/CommonTree_1', 5.45, 28.95, 0.65, 0.12],
      ['trees/CommonTree_5', 25.0, 28.0, 0.73, 0.12],
    ];
    for (const [name, x, z, scale, ground] of trees) {
      b.box(c.stoneDark, x, ground - 0.046, z, 1.28, 0.098, 1.30);
      b.floor(c.earth, x, ground + 0.008, z, 1.14, 1.16);
      this.model(name, x, ground, z, scale, this.random() * 360);
      this.collisions.addObstacle(x, z, 0.37, 0.39, 0, 3.2);
    }
    for (const z of [-9.65, -4.4, 2.65]) {
      this.model('trees/CommonTree_3', -15.49, 0.15, z, 0.56 + this.random() * 0.12, this.random() * 360);
    }
    this.planter(b, -8.5, -11.28, 6.2, 0.86);
    this.planter(b, -1.0, -11.28, 3.7, 0.86);
    this.planter(b, 7.06, -11.28, 5.65, 0.86);
    this.planter(b, -11.75, 12.15, 4.1, 1.48);
    this.planter(b, 12.14, 1.85, 1.33, 6.05);
    this.planter(b, -14.58, -2.0, 0.9, 12.35);
    this.planter(b, -8.0, 27.65, 3.25, 1.02);
    this.planter(b, 22.75, 15.62, 4.75, 1.23);
    for (const [x, z] of [[13.25, 8.8], [4.72, 14.63], [-3.85, 13.07]]) {
      this.model('roads/construction-cone', x, 0.016, z, 5.1, this.random() * 360, true, true);
    }
    b.finish();
  }

  private planter(b: StaticMesh, x: number, z: number, width: number, depth: number): void {
    const c = this.colors;
    b.box(c.stoneDark, x, 0.13, z, width, 0.26, depth);
    b.box(c.stone, x, 0.253, z, width + 0.08, 0.085, depth + 0.08);
    b.floor(c.earth, x, 0.30, z, width - 0.12, depth - 0.12);
    const longX = width >= depth;
    const length = longX ? width : depth;
    for (let along = -length / 2 + 0.43; along < length / 2 - 0.29; along += 0.71) {
      const spread = (this.random() - 0.5) * 0.24;
      const bx = x + (longX ? along : spread);
      const bz = z + (longX ? spread : along);
      this.model('nature/plant_bushDetailed', bx, 0.38, bz, 1.25 + this.random() * 0.42, this.random() * 360);
      this.model('nature/grass_leafsLarge', bx + 0.21, 0.36, bz + 0.20, 1.4, this.random() * 360, false, true);
      if (this.random() > 0.45) this.model('nature/flower_yellowB', bx - 0.23, 0.37, bz - 0.21, 1.4, 0, false, true);
    }
    this.collisions.addObstacle(x, z, width, depth, 0, 0.51);
  }
}
