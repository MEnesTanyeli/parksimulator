import { Asset, Color, StandardMaterial, type AppBase, type ContainerResource, type Entity, type Texture } from 'playcanvas';
import { pilotSedan, type PackModel } from '../config.ts';

// Compressed vehicle models live inside lazy application modules.
const vehicleModules = import.meta.glob<string>('./vehicle-pack/*.js', { import: 'default' });

const models = {
  'cars/sedan': 'glb', 'cars/suv-luxury': 'glb', 'cars/van': 'glb',
  'commercial/building-a': 'glb', 'commercial/building-c': 'glb', 'commercial/building-e': 'glb', 'commercial/building-f': 'glb',
  'commercial/building-h': 'glb', 'commercial/building-k': 'glb', 'commercial/building-skyscraper-a': 'glb',
  'industrial/building-r': 'glb', 'industrial/water-tower': 'glb',
  'roads/light-curved': 'glb', 'roads/construction-cone': 'gltf', 'roads/dumpster': 'glb',
  'nature/plant_bushDetailed': 'glb', 'nature/grass_leafsLarge': 'glb', 'nature/flower_yellowB': 'glb',
  'trees/CommonTree_1': 'glb', 'trees/CommonTree_3': 'glb', 'trees/CommonTree_5': 'glb', 'trees/CommonTree_5_Autumn': 'glb',
} as const satisfies Record<string, 'glb' | 'gltf'>;

export type ModelName = keyof typeof models;

const foliage: Record<string, string> = {
  grass: '#6f8260', colorYellow: '#d0ad54',
};

export class AssetManager {
  private readonly templates = new Map<ModelName, Entity>();
  private readonly localTemplates = new Map<string, Promise<Entity>>();
  private readonly materials = new Map<string, StandardMaterial>();
  sky!: Texture;

  get usesPilotSedan(): boolean { return this.hasLocalModel(pilotSedan); }

  hasLocalModel(model: PackModel): boolean { return `./vehicle-pack/${model.id}.js` in vehicleModules; }

  constructor(private readonly app: AppBase) {}

  async load(progress: (fraction: number) => void): Promise<void> {
    let completed = 0;
    const names = Object.keys(models) as ModelName[];
    const count = names.length + 1;
    const report = () => { progress(++completed / count); };
    await Promise.all([
      ...names.map(async name => {
        const customSedan = name === 'cars/sedan' && this.hasLocalModel(pilotSedan);
        const container = customSedan
          ? await this.loadPackedModel(pilotSedan.id)
          : (await this.loadAsset(name, 'container', `${import.meta.env.BASE_URL}assets/${name}.${models[name]}`)).resource as ContainerResource;
        if (!container) throw new Error(`Model yÃ¼klenemedi: ${name}`);
        const template = container.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
        if (!customSedan) this.prepare(name, template);
        this.templates.set(name, template);
        report();
      }),
      this.loadAsset('Kloofendal sky', 'texture', `${import.meta.env.BASE_URL}assets/kloofendal-sky.hdr`).then(asset => {
        this.sky = asset.resource as Texture;
        report();
      }),
    ]);
  }

  model(name: ModelName): Entity {
    const template = this.templates.get(name);
    if (!template) throw new Error(`Model yüklenemedi: ${name}`);
    return template.clone();
  }

  async localModel(model: PackModel): Promise<Entity | undefined> {
    if (!this.hasLocalModel(model)) return undefined;
    let template = this.localTemplates.get(model.id);
    if (!template) {
      template = this.loadPackedModel(model.id).then(container => {
        if (!container) throw new Error(`AraÃ§ modÃ¼lÃ¼ bulunamadÄ± (${model.id}).`);
        return container.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
      });
      this.localTemplates.set(model.id, template);
    }
    try {
      return (await template).clone();
    } catch (error) {
      console.warn(`Yerel araç yüklenemedi (${model.id}).`, error);
      return undefined;
    }
  }

  private async loadPackedModel(id: string): Promise<ContainerResource | undefined> {
    const loadModule = vehicleModules[`./vehicle-pack/${id}.js`];
    if (!loadModule) return undefined;
    const encoded = atob(await loadModule());
    const compressed = new Uint8Array(encoded.length);
    for (let index = 0; index < encoded.length; index++) compressed[index] = encoded.charCodeAt(index);
    const stream = new Blob([compressed.buffer as ArrayBuffer]).stream().pipeThrough(new DecompressionStream('gzip'));
    const bytes = await new Response(stream).arrayBuffer();
    const url = URL.createObjectURL(new Blob([bytes], { type: 'model/gltf-binary' }));
    try {
      return (await this.loadAsset(id, 'container', url)).resource as ContainerResource;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  private loadAsset(name: string, type: 'container' | 'texture', url: string): Promise<Asset> {
    const asset = new Asset(name, type, { url });
    this.app.assets.add(asset);
    return new Promise((resolve, reject) => {
      asset.once('load', resolve);
      asset.once('error', error => reject(new Error(`${name}: ${String(error)}`)));
      this.app.assets.load(asset);
    });
  }

  private prepare(name: ModelName, template: Entity): void {
    for (const render of template.findComponents('render')) {
      for (const mesh of render.meshInstances) {
        const original = mesh.material;
        if (!(original instanceof StandardMaterial)) continue;
        const group = name.split('/')[0];
        const finish = group === 'cars' && render.entity.name === 'body' ? 'body' : 'default';
        const key = `${group}/${original.name}/${finish}`;
        let material = this.materials.get(key);
        if (!material) {
          material = original.clone();
          material.name = key;
          material.useMetalness = true;
          material.metalness = 0;
          material.gloss = finish === 'body' ? 0.56 : 0.23;
          if (finish === 'body') {
            material.clearCoat = 0.15;
            material.clearCoatGloss = 0.72;
          }
          if (group === 'nature') {
            const tint = foliage[original.name];
            if (tint) material.diffuse = new Color().fromString(tint);
          }
          if (group === 'commercial' || group === 'industrial') {
            material.diffuse = new Color(0.94, 0.93, 0.92);
          }
          material.update();
          this.materials.set(key, material);
        }
        mesh.material = material;
      }
    }
  }
}
