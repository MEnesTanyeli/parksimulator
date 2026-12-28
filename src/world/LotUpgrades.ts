import { Color, Entity, type GraphicsDevice } from 'playcanvas';
import { layout } from '../config.ts';
import { canvasMaterial, displayText, type Palette } from './Art.ts';
import type { CollisionWorld } from './CollisionWorld.ts';
import { StaticMesh } from './StaticMesh.ts';

export class LotUpgrades {
  readonly camera = new Entity('Güvenlik kamerası');
  readonly vending = new Entity('İçecek otomatı');
  readonly lighting = new Entity('Otopark aydınlatması');
  readonly assistant = new Entity('Yardımcı vale');
  private readonly lamps: Entity[] = [];
  private readonly lampPosts: { enabled: boolean }[] = [];
  private readonly vendingBlocker: { enabled: boolean };
  private readonly glow;
  private switchedOn = false;

  constructor(device: GraphicsDevice, root: Entity, c: Palette, collisions: CollisionWorld) {
    for (const entity of [this.camera, this.vending, this.lighting, this.assistant]) {
      root.addChild(entity);
      entity.enabled = false;
    }
    this.glow = c.cream.clone();

    const camera = new StaticMesh(device, this.camera);
    const position = layout.upgrades.camera;
    camera.box(c.edge, position.x, position.y + 0.12, position.z + 0.16, 0.12, 0.2, 0.25);
    camera.box(c.cream, position.x, position.y, position.z, 0.24, 0.18, 0.37);
    camera.box(c.frame, position.x, position.y, position.z - 0.198, 0.18, 0.122, 0.028);
    camera.box(c.glass, position.x, position.y, position.z - 0.219, 0.078, 0.073, 0.027);
    camera.finish();

    const vending = new StaticMesh(device, this.vending);
    const { x, z } = layout.upgrades.vending;
    vending.box(c.teal, x, 0.99, z, 0.91, 1.96, 0.49);
    vending.box(c.edge, x, 0.39, z - 0.252, 0.59, 0.24, 0.029);
    vending.box(c.accent, x + 0.32, 1.04, z - 0.26, 0.09, 0.33, 0.035);
    const fascia = canvasMaterial(device, 'Otomat vitrini', 128, 256, ctx => {
      ctx.fillStyle = '#263c3e'; ctx.fillRect(0, 0, 128, 256);
      displayText(ctx, 'İÇECEK', 64, 23, 28, '#f0c770', 'center', 800);
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 4; col++) {
          ctx.fillStyle = ['#b64e43', '#d9b66a', '#629f9e', '#e9dfc5'][(col + row) % 4];
          ctx.fillRect(13 + 28 * col, 57 + 57 * row, 16, 35);
        }
        ctx.fillStyle = '#101e21'; ctx.fillRect(4, 94 + 57 * row, 120, 5);
      }
    });
    vending.sign(fascia, x - 0.067, 1.28, z - 0.251, 0.66, 1.10, Math.PI);
    vending.finish();
    this.vendingBlocker = collisions.addObstacle(x, z, 0.91, 0.49, 0, 1.97);
    this.vendingBlocker.enabled = false;

    const lighting = new StaticMesh(device, this.lighting);
    for (const [lx, lz] of layout.upgrades.lamps) {
      lighting.box(c.frame, lx, 2.45, lz, 0.15, 4.9, 0.15);
      lighting.box(c.concrete, lx, 0.12, lz, 0.32, 0.24, 0.32);
      lighting.box(c.edge, lx, 4.94, lz, 0.7, 0.14, 0.35);
      lighting.box(this.glow, lx, 4.85, lz, 0.62, 0.06, 0.28);
      const lamp = new Entity('Saha lambası');
      lamp.addComponent('light', { type: 'spot', color: new Color(1, 0.83, 0.62), intensity: 3.3, range: 19,
        innerConeAngle: 32, outerConeAngle: 72, castShadows: false });
      lamp.setLocalPosition(lx, 4.82, lz);
      lamp.enabled = false;
      this.lighting.addChild(lamp);
      this.lamps.push(lamp);
      const post = collisions.addObstacle(lx, lz, 0.32, 0.32, 0, 4.96);
      post.enabled = false;
      this.lampPosts.push(post);
    }
    lighting.finish();

    const assistant = new StaticMesh(device, this.assistant);
    const staff = layout.upgrades.assistant;
    for (const side of [-0.105, 0.105]) assistant.box(c.edge, staff.x + side, 0.46, staff.z, 0.15, 0.89, 0.19);
    assistant.box(c.teal, staff.x, 1.13, staff.z, 0.48, 0.53, 0.26);
    assistant.box(c.accent, staff.x, 1.22, staff.z - 0.14, 0.33, 0.13, 0.038);
    assistant.box(c.woodLight, staff.x, 1.52, staff.z, 0.22, 0.26, 0.21);
    assistant.box(c.edge, staff.x, 1.66, staff.z - 0.025, 0.25, 0.08, 0.26);
    assistant.finish();
  }

  sync(camera: boolean, vending: boolean, lighting: boolean, assistant: boolean, night: boolean): void {
    this.camera.enabled = camera;
    this.vending.enabled = vending;
    this.vendingBlocker.enabled = vending;
    this.assistant.enabled = assistant;
    this.lighting.enabled = lighting;
    for (const post of this.lampPosts) post.enabled = lighting;
    const on = lighting && night;
    if (on === this.switchedOn) return;
    this.switchedOn = on;
    for (const lamp of this.lamps) lamp.enabled = on;
    this.glow.emissive.set(on ? 1 : 0, on ? 0.74 : 0, on ? 0.38 : 0);
    this.glow.update();
  }
}
