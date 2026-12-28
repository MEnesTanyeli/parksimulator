import {
  ADDRESS_CLAMP_TO_EDGE, ADDRESS_REPEAT, BLEND_NORMAL, Color, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR,
  PIXELFORMAT_SRGBA8, StandardMaterial, Texture, type GraphicsDevice,
} from 'playcanvas';

export function surface(name: string, color: string, gloss = 0.22): StandardMaterial {
  const material = new StandardMaterial();
  material.name = name;
  material.diffuse = new Color().fromString(color);
  material.gloss = gloss;
  material.useMetalness = true;
  material.metalness = 0;
  material.update();
  return material;
}

export function canvasMaterial(device: GraphicsDevice, name: string, width: number, height: number,
  draw: (ctx: CanvasRenderingContext2D) => void, options: { alpha?: boolean; tile?: boolean; unlit?: boolean } = {}): StandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const wrap = options.tile ? ADDRESS_REPEAT : ADDRESS_CLAMP_TO_EDGE;
  const map = new Texture(device, {
    name, width, height, format: PIXELFORMAT_SRGBA8, addressU: wrap, addressV: wrap,
    minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR, flipY: true, anisotropy: 4,
  });
  map.setSource(canvas);
  const material = surface(name, options.unlit ? '#000000' : '#ffffff', 0.16);
  if (options.unlit) {
    material.emissive = Color.WHITE.clone();
    material.emissiveMap = map;
    material.useLighting = false;
    material.useSkybox = false;
  } else {
    material.diffuseMap = map;
  }
  if (options.alpha) {
    material.opacityMap = map;
    material.opacityMapChannel = 'a';
    material.blendType = BLEND_NORMAL;
    material.depthWrite = false;
  }
  material.update();
  return material;
}

export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function asphalt(device: GraphicsDevice, name: string, rgb: readonly number[], seed: number): StandardMaterial {
  return canvasMaterial(device, name, 512, 512, ctx => {
    const rand = seededRandom(seed);
    const image = ctx.createImageData(512, 512);
    for (let y = 0; y < 512; y++) {
      for (let x = 0; x < 512; x++) {
        const index = (y * 512 + x) * 4;
        const ripple = 3.1 * Math.sin(x * Math.PI / 128) * Math.sin(y * Math.PI / 256)
          + 1.8 * Math.cos((x + y) * Math.PI / 64);
        const grain = (rand() + rand() - 1) * 19 + ripple;
        for (let band = 0; band < 3; band++) image.data[index + band] = rgb[band] + grain;
        image.data[index + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    for (let n = 0; n < 2100; n++) {
      const shade = rand() > 0.56 ? '208,199,180' : '18,23,25';
      ctx.fillStyle = `rgba(${shade},${0.04 + rand() * 0.14})`;
      ctx.fillRect(rand() * 512, rand() * 512, 1 + rand() * 2.25, 0.75 + rand() * 1.4);
    }
  }, { tile: true });
}

function pavers(device: GraphicsDevice): StandardMaterial {
  return canvasMaterial(device, 'Jointed limestone sidewalk', 512, 512, ctx => {
    const rand = seededRandom(107);
    ctx.fillStyle = '#7b7c74';
    ctx.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 8; row++) {
      for (let col = -1; col < 8; col++) {
        const x = col * 64 + (row % 2 ? 32 : 0);
        const y = row * 64;
        const shade = 158 + Math.floor(rand() * 18);
        ctx.fillStyle = `rgb(${shade + 10},${shade + 5},${shade - 4})`;
        ctx.fillRect(x + 1, y + 1, 62, 62);
        ctx.fillStyle = '#e1d8bd77';
        ctx.fillRect(x + 1, y + 1, 62, 1);
        ctx.fillRect(x + 1, y + 1, 1, 62);
      }
    }
    for (let n = 0; n < 10400; n++) {
      ctx.fillStyle = rand() > 0.44 ? '#e6dec326' : '#66675931';
      ctx.fillRect(rand() * 512, rand() * 512, rand() * 2.2 + 0.4, rand() * 1.6 + 0.4);
    }
  }, { tile: true });
}

function glass(device: GraphicsDevice): StandardMaterial {
  const material = canvasMaterial(device, 'Smoked teal booth glazing', 256, 128, ctx => {
    const gradient = ctx.createLinearGradient(0, 0, 100, 128);
    gradient.addColorStop(0, '#779a9e');
    gradient.addColorStop(0.47, '#42656a');
    gradient.addColorStop(1, '#192f37');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#c5ded52b';
    ctx.beginPath();
    ctx.moveTo(12, 0); ctx.lineTo(127, 0); ctx.lineTo(54, 128); ctx.lineTo(2, 128); ctx.fill();
    ctx.fillStyle = '#d5e5cf18';
    ctx.beginPath();
    ctx.moveTo(155, 0); ctx.lineTo(182, 0); ctx.lineTo(99, 128); ctx.lineTo(77, 128); ctx.fill();
    ctx.fillStyle = '#152b3866';
    ctx.fillRect(0, 100, 256, 28);
  });
  material.gloss = 0.82;
  material.clearCoat = 0.29;
  material.clearCoatGloss = 0.83;
  material.update();
  return material;
}

function brick(device: GraphicsDevice, name: string, color: readonly number[]): StandardMaterial {
  return canvasMaterial(device, name, 512, 512, ctx => {
    const random = seededRandom(271);
    ctx.fillStyle = '#aa9882';
    ctx.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 16; row++) {
      for (let col = -1; col < 8; col++) {
        const x = col * 64 + (row % 2 ? 32 : 0);
        const y = row * 32;
        const variation = random() * 24 - 12;
        ctx.fillStyle = `rgb(${color.map(value => value + variation).join(',')})`;
        ctx.fillRect(x + 1, y + 1, 62, 30);
        ctx.fillStyle = '#f8e3be26';
        ctx.fillRect(x + 2, y + 1, 60, 2);
        ctx.fillStyle = '#37271f33';
        ctx.fillRect(x + 2, y + 29, 61, 2);
      }
    }
    for (let point = 0; point < 11000; point++) {
      ctx.fillStyle = random() > 0.48 ? '#f8e6bd16' : '#2e25241c';
      ctx.fillRect(random() * 512, random() * 512, random() * 2.3 + 0.4, random() * 1.7 + 0.4);
    }
  }, { tile: true });
}

export function createPalette(device: GraphicsDevice) {
  const color = surface;
  return {
    asphalt: asphalt(device, 'Asphalt with fine aggregate', [73, 79, 80], 13),
    road: asphalt(device, 'Rolled street asphalt', [64, 68, 68], 41),
    concrete: color('Warm concrete', '#a9a496'),
    curb: color('Limestone curb', '#c7bcaa'),
    pavers: pavers(device),
    white: color('Ivory road paint', '#ddd7bd'),
    accent: color('Taxi yellow', '#ebad40'),
    amberDark: color('Dark safety yellow', '#a96a23'),
    amberPale: color('Faded amber marking', '#c9a458'),
    returnPaint: color('Blue return lane paint', '#75c1d4'),
    edge: color('Charcoal powder coat', '#2b3434', 0.37),
    teal: color('Deep petroleum blue', '#234448', 0.39),
    frame: color('Joinery', '#192b2d', 0.47),
    zinc: color('Satin zinc', '#7d8989', 0.53),
    glass: glass(device),
    brick: brick(device, 'Weathered reddish masonry', [144, 92, 74]),
    wood: color('Thermowood honey', '#976443'),
    woodLight: color('Thermowood golden', '#b78456'),
    woodDark: color('Thermowood shadow', '#6e4c3b'),
    clay: color('Terracotta planter', '#9e604b'),
    earth: color('Dry loam', '#504539'),
    grass: color('Muted verge green', '#77764c'),
    stone: color('Plaster and stone', '#b9ab8d'),
    stoneDark: color('Wall plinth', '#82796b'),
    rust: color('Oxide enamel', '#ad513c'),
    cream: color('Ivory panel', '#e1ccb0'),
    roof: color('Dark zinc roof', '#333c3d', 0.45),
    contact: canvasMaterial(device, 'Soft contact shadow', 128, 128, ctx => {
      ctx.scale(1, 0.88);
      const fade = ctx.createRadialGradient(64, 72.7, 14, 64, 72.7, 62);
      fade.addColorStop(0, '#0a1113bf');
      fade.addColorStop(0.56, '#0a111378');
      fade.addColorStop(1, '#0a111300');
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, 128, 146);
    }, { alpha: true, unlit: true }),
  };
}

export type Palette = ReturnType<typeof createPalette>;

export function displayText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number,
  fontSize: number, color: string, align: CanvasTextAlign = 'left', weight = 700): void {
  ctx.font = `${weight} ${fontSize}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}
