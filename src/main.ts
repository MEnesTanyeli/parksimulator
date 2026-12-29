import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-ext-700.css';
import '@fontsource/barlow-condensed/latin-800.css';
import '@fontsource/barlow-condensed/latin-ext-800.css';
import '@fontsource-variable/inter/wght.css';
import './ui/style.css';

import {
  AppBase, AppOptions, CameraComponentSystem, ContainerHandler, createGraphicsDevice, DEVICETYPE_WEBGL2,
  LightComponentSystem, ParticleSystemComponentSystem, RenderComponentSystem, TextureHandler,
} from 'playcanvas';
import { AssetManager } from './assets/AssetManager.ts';
import { GameCore } from './GameCore.ts';
import { UIManager } from './ui/UIManager.ts';

const ui = new UIManager();

async function boot(): Promise<void> {
  let device;
  try {
    device = await createGraphicsDevice(ui.canvas, {
      deviceTypes: [DEVICETYPE_WEBGL2], alpha: false, antialias: true, powerPreference: 'high-performance',
    });
    if (!device.isWebGL2) throw new Error('WebGL2 bağlamı açılamadı.');
  } catch (error) {
    console.error(error);
    ui.fail('WebGL2 açılamadı. Donanım hızlandırması açık bir masaüstü tarayıcısında tekrar dene.');
    return;
  }
  device.maxPixelRatio = 1;
  const app = new AppBase(ui.canvas);
  const options = new AppOptions();
  options.graphicsDevice = device;
  options.devtools = false;
  options.componentSystems = [CameraComponentSystem, LightComponentSystem, RenderComponentSystem, ParticleSystemComponentSystem];
  options.resourceHandlers = [ContainerHandler, TextureHandler];
  app.init(options);

  const assets = new AssetManager(app);
  ui.progress(0.07, 'Araçlar ve çevre yükleniyor…');
  await Promise.all([
    assets.load(fraction => ui.progress(0.07 + fraction * 0.81, 'Araçlar ve çevre yükleniyor…')),
    document.fonts.load('800 48px "Barlow Condensed"', 'VALE OTOPARKI GİRİŞ ÇIKIŞ'),
    document.fonts.load('700 48px "Barlow Condensed"', 'VALE OTOPARKI GİRİŞ ÇIKIŞ'),
  ]);
  ui.progress(0.91, 'Gün ışığı ve saha hazırlanıyor…');
  const game = new GameCore(app, assets, ui);
  await game.loadSavedVehicles();
  ui.progress(1, 'Otopark hazır');
  app.start();
}

boot().catch(error => {
  console.error(error);
  ui.fail('Otopark hazırlanamadı. Sahneyi yeniden yükle.');
});
