import {
  Color, Entity, EnvLighting, FOG_LINEAR, PIXELFORMAT_RGBA8, Quat, reprojectTexture,
  SHADOW_PCF3_32F, SHADOW_PCF5_32F, Texture, TEXTUREPROJECTION_EQUIRECT, TEXTURETYPE_RGBP,
  Vec3, type AppBase, type StandardMaterial,
} from 'playcanvas';
import type { AssetManager } from '../assets/AssetManager.ts';
import { graphicsPresets, type GraphicsQuality, type ShadowQuality } from '../config.ts';
import type { CustomerManager } from '../customers/CustomerManager.ts';
import type { ParkingManager } from '../parking/ParkingManager.ts';
import type { PlayerController } from '../player/PlayerController.ts';
import { createPalette } from './Art.ts';
import { CollisionWorld } from './CollisionWorld.ts';
import { District } from './District.ts';
import { Lot } from './Lot.ts';

export class WorldManager {
  readonly root = new Entity('Karaköy · Rıhtım Caddesi');
  readonly collisions = new CollisionWorld();
  readonly contactShadow: StandardMaterial;
  readonly lot: Lot;
  private readonly sun = new Entity('Afternoon sunlight');
  private readonly district: District;

  constructor(private readonly app: AppBase, assets: AssetManager) {
    const device = app.graphicsDevice;
    app.root.addChild(this.root);
    const palette = createPalette(device);
    this.contactShadow = palette.contact;
    this.district = new District(device, this.root, assets, palette, this.collisions);
    this.district.build();
    this.lot = new Lot(device, this.root, palette, this.collisions);
    this.lighting(assets.sky);
  }

  private lighting(source: Texture): void {
    const { scene, graphicsDevice } = this.app;
    source.projection = TEXTUREPROJECTION_EQUIRECT;
    const sky = new Texture(graphicsDevice, {
      name: 'Kloofendal day sky', cubemap: true, width: 256, height: 256,
      format: PIXELFORMAT_RGBA8, type: TEXTURETYPE_RGBP, mipmaps: true,
    });
    reprojectTexture(source, sky, { numSamples: 16 });
    const lighting = EnvLighting.generateLightingSource(sky, { size: 64 });
    scene.skybox = sky;
    scene.envAtlas = EnvLighting.generateAtlas(lighting, { size: 256, numReflectionSamples: 96, numAmbientSamples: 192 });
    lighting.destroy();
    scene.skyboxIntensity = 0.67;
    scene.skyboxRotation = new Quat().setFromEulerAngles(0, 115, 0);
    scene.ambientLight = new Color(0.49, 0.52, 0.56);
    scene.fog.type = FOG_LINEAR;
    scene.fog.color = new Color().fromString('#c2c5bf');
    scene.fog.start = 36;
    scene.fog.end = 124;

    this.sun.addComponent('light', {
      type: 'directional', color: new Color(1, 0.914, 0.80), intensity: 1.46, castShadows: true,
      shadowResolution: 2048, shadowDistance: 53, shadowType: SHADOW_PCF5_32F,
      shadowBias: 0.12, normalOffsetBias: 0.038, shadowIntensity: 0.84,
      numCascades: 2, cascadeDistribution: 0.56, cascadeBlend: 0.15,
    });
    this.sun.setLocalEulerAngles(47, -32, 0);
    this.root.addChild(this.sun);
    const fill = new Entity('Soft sky bounce');
    fill.addComponent('light', { type: 'directional', color: new Color(0.75, 0.83, 1), intensity: 0.29 });
    fill.setLocalEulerAngles(38, 142, 22);
    this.root.addChild(fill);
    this.app.scene.clusteredLightingEnabled = false;
  }

  applyGraphics(quality: GraphicsQuality, shadows: ShadowQuality): void {
    this.district.details.enabled = graphicsPresets[quality].details;
    const light = this.sun.light!;
    light.castShadows = shadows !== 'off';
    light.shadowType = shadows === 'high' ? SHADOW_PCF5_32F : SHADOW_PCF3_32F;
    light.shadowResolution = shadows === 'high' ? 2048 : 1024;
    light.numCascades = shadows === 'high' ? 2 : 1;
    light.shadowDistance = shadows === 'high' ? 53 : 42;
  }

  update(dt: number, customer: CustomerManager, player: PlayerController | null): void {
    this.lot.entry.update(dt, customer.entryRequested, player);
    this.lot.exit.update(dt, customer.exitRequested, player);
  }

  refresh(parking: ParkingManager): void {
    this.lot.updateBays(parking);
  }

  hasSight(from: Vec3, to: Vec3): boolean {
    return this.collisions.cameraFraction(from, to, 0.03) >= 0.99;
  }
}
