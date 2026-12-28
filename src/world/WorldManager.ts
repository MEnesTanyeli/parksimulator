import {
  BLEND_NORMAL, Color, Curve, CurveSet, EMITTERSHAPE_BOX, Entity, EnvLighting, FOG_LINEAR,
  PIXELFORMAT_RGBA8, Quat, reprojectTexture,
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
import { EnvironmentManager } from './EnvironmentManager.ts';
import { LotUpgrades } from './LotUpgrades.ts';

export class WorldManager {
  readonly root = new Entity('Karaköy · Rıhtım Caddesi');
  readonly collisions = new CollisionWorld();
  readonly contactShadow: StandardMaterial;
  readonly lot: Lot;
  readonly upgrades: LotUpgrades;
  readonly environment = new EnvironmentManager();
  private readonly sun = new Entity('Afternoon sunlight');
  private readonly fill = new Entity('Soft sky bounce');
  private readonly rain = new Entity('Rainfall');
  private readonly sunColor = new Color();
  private readonly district: District;
  private raining = false;

  constructor(private readonly app: AppBase, assets: AssetManager) {
    const device = app.graphicsDevice;
    app.root.addChild(this.root);
    const palette = createPalette(device);
    this.contactShadow = palette.contact;
    this.district = new District(device, this.root, assets, palette, this.collisions);
    this.district.build();
    this.lot = new Lot(device, this.root, palette, this.collisions);
    this.upgrades = new LotUpgrades(device, this.root, palette, this.collisions);
    this.lighting(assets.sky);
    this.createRain();
    this.applyEnvironment();
  }

  private createRain(): void {
    this.rain.addComponent('particlesystem', {
      autoPlay: false,
      numParticles: 520,
      lifetime: 1.25,
      rate: 0.0045,
      rate2: 0.009,
      preWarm: true,
      loop: true,
      emitterShape: EMITTERSHAPE_BOX,
      emitterExtents: new Vec3(16, 7, 16),
      wrap: true,
      wrapBounds: new Vec3(32, 18, 32),
      localSpace: false,
      velocityGraph: new CurveSet([
        [0, -0.45, 1, -0.45],
        [0, -9.5, 1, -9.5],
        [0, -0.3, 1, -0.3],
      ]),
      velocityGraph2: new CurveSet([
        [0, 0.45, 1, 0.45],
        [0, -12, 1, -12],
        [0, 0.3, 1, 0.3],
      ]),
      colorGraph: new CurveSet([
        [0, 0.63, 1, 0.63],
        [0, 0.76, 1, 0.76],
        [0, 0.88, 1, 0.88],
      ]),
      alphaGraph: new Curve([0, 0.04, 0.08, 0.58, 0.82, 0.5, 1, 0]),
      scaleGraph: new Curve([0, 0.012, 1, 0.012]),
      blendType: BLEND_NORMAL,
      depthWrite: false,
      lighting: false,
      intensity: 0.7,
      alignToMotion: true,
      stretch: 0.033,
    });
    this.rain.particlesystem!.enabled = false;
    this.root.addChild(this.rain);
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
    this.fill.addComponent('light', { type: 'directional', color: new Color(0.75, 0.83, 1), intensity: 0.29 });
    this.fill.setLocalEulerAngles(38, 142, 22);
    this.root.addChild(this.fill);
    this.app.scene.clusteredLightingEnabled = false;
  }

  private applyEnvironment(): void {
    const hour = this.environment.hour;
    const profile = this.daylight(hour);
    const rainy = this.environment.weather === 'rainy';
    const night = Math.max(0, Math.min(1, (hour - 19) / 4));
    const sunScale = rainy ? 0.62 : 1;
    const ambientScale = rainy ? 0.9 : 1;
    const sunlight = this.sun.light!;
    sunlight.intensity = profile.intensity * sunScale;
    sunlight.color = this.sunColor.set(1, 0.92 - profile.warmth * 0.18, 0.82 - profile.warmth * 0.26);

    const ambient = this.app.scene.ambientLight;
    ambient.set(
      (0.49 + profile.warmth * 0.055) * profile.ambient * 1.9 * ambientScale + night * 0.024,
      (0.52 - profile.warmth * 0.035) * profile.ambient * 1.9 * ambientScale + night * 0.044,
      (0.56 - profile.warmth * 0.085) * profile.ambient * 1.9 * ambientScale + night * 0.078,
    );
    this.fill.light!.intensity = 0.13 + profile.ambient * 0.33 * ambientScale;
    this.app.scene.skyboxIntensity = (0.42 + profile.intensity * 0.17) * (rainy ? 0.82 : 1) * (1 - night * 0.86);

    const fog = this.app.scene.fog;
    fog.start = rainy ? 26 : 36;
    fog.end = rainy ? 98 : 124;
    fog.color.set((rainy ? 0.5 : 0.76 - profile.warmth * 0.12) * (1 - night * 0.86),
      (rainy ? 0.56 : 0.77 - profile.warmth * 0.14) * (1 - night * 0.8),
      (rainy ? 0.6 : 0.75 - profile.warmth * 0.12) * (1 - night * 0.7));
  }

  private daylight(hour: number): { intensity: number; warmth: number; ambient: number } {
    const points = [
      { hour: 6, intensity: 0.52, warmth: 0.92, ambient: 0.31 },
      { hour: 8, intensity: 1.12, warmth: 0.68, ambient: 0.44 },
      { hour: 11, intensity: 1.39, warmth: 0.26, ambient: 0.50 },
      { hour: 14, intensity: 1.46, warmth: 0.12, ambient: 0.52 },
      { hour: 17, intensity: 1.25, warmth: 0.36, ambient: 0.46 },
      { hour: 19, intensity: 0.83, warmth: 0.72, ambient: 0.37 },
      { hour: 22, intensity: 0.43, warmth: 0.96, ambient: 0.26 },
      { hour: 24, intensity: 0.03, warmth: 0.2, ambient: 0.12 },
    ];
    const right = points.findIndex(point => point.hour >= hour);
    if (right === 0) return points[0];
    if (right < 0) return points[points.length - 1];
    const from = points[right - 1];
    const to = points[right];
    const blend = (hour - from.hour) / (to.hour - from.hour);
    return {
      intensity: from.intensity + (to.intensity - from.intensity) * blend,
      warmth: from.warmth + (to.warmth - from.warmth) * blend,
      ambient: from.ambient + (to.ambient - from.ambient) * blend,
    };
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

  environmentAt(seconds: number, camera: Entity): void {
    this.environment.setTime(seconds);
    this.applyEnvironment();
    this.syncRain(camera);
  }

  pauseWeather(paused: boolean): void {
    if (!this.raining) return;
    if (paused) this.rain.particlesystem!.pause();
    else this.rain.particlesystem!.unpause();
  }

  private syncRain(camera: Entity): void {
    const position = camera.getPosition();
    this.rain.setPosition(position.x, 11.5, position.z);
    const raining = this.environment.weather === 'rainy';
    const particles = this.rain.particlesystem!;
    if (raining && !this.raining) {
      particles.enabled = true;
      particles.reset();
      particles.play();
    } else if (!raining && this.raining) {
      particles.stop();
      particles.enabled = false;
    }
    this.raining = raining;
  }

  refresh(parking: ParkingManager): void {
    this.lot.updateBays(parking);
  }

  hasSight(from: Vec3, to: Vec3): boolean {
    return this.collisions.cameraFraction(from, to, 0.03) >= 0.99;
  }
}
