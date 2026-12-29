const standardServiceFee = 50;

export const gameConfig = {
  startingMoney: 0,
  deliveryReward: standardServiceFee,
  pickupDelays: [14, 32, 38],
  parkingHold: 0.55,
  stoppedSpeed: 0.18,
  parkingAngle: 13 * Math.PI / 180,
  fixedStep: 1 / 90,
  maximumFrame: 0.08,
  vehicleAudio: { driverLevel: 0.52, trafficLevel: 0.37, hornLevel: 0.54, hornDuration: 0.34, referenceDistance: 4 },
  headlights: { color: '#fff0cc', emission: 1.65, intensity: 4.4, range: 14, pitch: 82, innerCone: 14, outerCone: 26 },
  progression: {
    xpThresholds: [0, 40, 120, 220, 340, 480, 640, 820, 1020, 1250],
    normalXp: 20,
    perfectXp: 25,
    intervals: [[30, 40], [30, 40], [28, 38], [27, 36], [25, 35],
      [24, 34], [22, 32], [18, 27], [17, 26], [16, 25]],
    largeChance: [0, 0, 0.1, 0.2, 0.3, 0.3, 0.4, 0.4, 0.4, 0.4],
    maxWaiting: 3,
    firstArrival: 0.28,
  },
  service: {
    patience: [[25, 35], [15, 25], [10, 15]],
    qualityBands: [50, 70, 90],
    tipChances: [0, 0.1, 0.25, 0.5],
    tips: [[5, 45], [10, 30], [15, 15], [25, 8], [50, 2]],
    damage: [[0.9, 5], [3.2, 15], [6, 30]],
    contactResetSeconds: 0.22,
    existingDamageChance: 0.24,
    complaintChance: { actual: 0.65, unfounded: 0.12 },
    unfoundedClaim: 15,
    fastWaitRatio: 0.5,
    vendingChance: 0.27,
    vendingIncome: 3,
    assistantWage: 55,
    assistantWait: 4,
    assistantSpeed: 2.8,
  },
  shift: { open: 8, close: 18, nightClose: 24, daylightSeconds: 480 },
  environment: {
    weatherOffset: 37.5,
    cycleSeconds: 300,
    morningEndHour: 11,
    noonEndHour: 17,
    rainyWindows: [[76, 128], [216, 268]],
    rain: { particles: 480, lifetime: 0.85, spawnInterval: 0.0023, volume: [22, 4.5, 22] },
  },
} as const;

export const layout = {
  bays: Array.from({ length: 6 }, (_, index) => ({
    id: index + 1,
    x: -10.5 + index * 3.7,
    z: -7.65,
    halfWidth: 1.8,
    halfLength: 3.17,
  })),
  intake: { x: 8, z: 6.65, halfWidth: 1.86, halfLength: 3.12 },
  returnBay: { x: -1, z: 6.65, halfWidth: 2, halfLength: 3.3 },
  entry: { x: 8, z: 13.0 },
  exit: { x: -1.0, z: 13.0 },
  road: { nearLane: 19.7, farLane: 23.55 },
  damageArea: { halfWidth: 14.5, north: -12, south: 14.5 },
  assistantDrivingArea: { west: -12.8, east: 12.35, north: -9.8, south: 11.1 },
  rainHeightAboveCamera: 3.1,
  upgrades: {
    camera: { x: 4.82, y: 2.83, z: 10.61 },
    vending: { x: 3.08, z: 10.12 },
    lamps: [[-12.7, -11.38], [12.35, -11.38], [-13.05, 9.2], [12.55, 9.2]],
    assistant: { x: 2.13, z: 10.34 },
  },
  markers: { roofClearance: 0.24, returnBayHeight: 0.45 },
  playerStart: { x: 4.68, z: 5.93, yaw: -1.38, pitch: -0.04 },
  playerRecovery: [[4.68, 5.93], [3.5, 9.16], [10.9, 8.1], [4.6, 0], [-4.7, 4.4]],
} as const;

export const upgrades = {
  camera: { label: 'Güvenlik kamerası', level: 5, price: 500, icon: '◉', description: 'Satın aldıktan sonra gerçekleşen hasar olaylarını kaydeder.' },
  vending: { label: 'İçecek otomatı', level: 6, price: 350, icon: '▤', description: 'Bazı müşteri ziyaretlerinde 3 $ ek gelir.' },
  lighting: { label: 'Aydınlatma sistemi', level: 7, price: 750, icon: '☀', description: 'Otoparkı aydınlatır ve müşteri kabulünü 24:00’e uzatır.' },
  assistant: { label: 'Yardımcı vale', level: 9, price: 1500, icon: '♟', description: 'Park ve teslim görevlerini alabilir. Ücret 55 $ / vardiya.' },
} as const;
export type Upgrade = keyof typeof upgrades;

export const vehicleClasses = {
  car: { label: 'Otomobil', fee: standardServiceFee, damageMultiplier: 1, reverseSpeed: 4.2, reverseAcceleration: 3.6,
    brake: 10.8, handbrake: 15, coast: 3.9, steering: 0.67, steeringRate: 3.9 },
  large: { label: 'Büyük araç', fee: 80, damageMultiplier: 1.5, reverseSpeed: 3.7, reverseAcceleration: 2.8,
    brake: 8.7, handbrake: 12, coast: 3.25, steering: 0.60, steeringRate: 2.95 },
} as const;
export type VehicleClass = keyof typeof vehicleClasses;

export type VehicleSpec = {
  asset: string; category: VehicleClass; label: string;
  scaleX: number; scaleY: number; scaleZ: number; modelOffsetZ: number;
  halfWidth: number; halfLength: number; height: number; headlightMount: readonly [number, number, number];
  wheelbase: number; wheelRadius: number; doorZ: number; maxSpeed: number; acceleration: number;
};

// Dimensions and axle positions correspond to the transformed Kenney GLB meshes, in metres.
export const vehicleSpecs = [
  { asset: 'sedan', category: 'car', label: 'Mercan sedan', scaleX: 1.26, scaleY: 1.19, scaleZ: 1.72,
    modelOffsetZ: -0.043, halfWidth: 0.95, halfLength: 2.20, height: 1.55,
    headlightMount: [0.52, 0.77, -2.06],
    wheelbase: 2.27, wheelRadius: 0.357, doorZ: -0.48, maxSpeed: 11.1, acceleration: 5.3 },
  { asset: 'suv-luxury', category: 'large', label: 'Altın SUV', scaleX: 1.38, scaleY: 1.37, scaleZ: 1.66,
    modelOffsetZ: 0.042, halfWidth: 1.04, halfLength: 2.37, height: 1.78,
    headlightMount: [0.57, 0.94, -2.06],
    wheelbase: 2.52, wheelRadius: 0.411, doorZ: -0.54, maxSpeed: 10.2, acceleration: 4.7 },
  { asset: 'van', category: 'large', label: 'Mavi minibüs', scaleX: 1.37, scaleY: 1.51, scaleZ: 1.74,
    modelOffsetZ: -0.0435, halfWidth: 1.03, halfLength: 2.39, height: 2.04,
    headlightMount: [0.61, 0.97, -2.25],
    wheelbase: 2.64, wheelRadius: 0.453, doorZ: -0.81, maxSpeed: 9.5, acceleration: 4.25 },
] as const satisfies readonly VehicleSpec[];

export const wheelNodes = ['wheel-front-left', 'wheel-front-right', 'wheel-back-left', 'wheel-back-right'] as const;

type Axle = readonly [halfTrack: number, height: number, z: number, radius: number];
type Wheel = { position: readonly [number, number, number]; radius: number };
type CarDimensions = readonly [width: number, height: number, length: number];
type Position = readonly [number, number, number];

const axleWheels = ([x, y, z, radius]: Axle): Wheel[] => [
  { position: [-x, y, z], radius }, { position: [x, y, z], radius },
];

export const sedanPackFile = 'car/low_poly_sedans_11_cars_pack.glb';
export const trackRollerRadius = 0.1386;
export const packTailLamps = { color: '#ff2113', night: 0.35, brake: 2.25 } as const;

export type PackColor = { label: string; paint: string | null };
export type PackModel = {
  id: string; saveId: number; file: string; category: VehicleClass; dimensions: CarDimensions;
  widthScale: number; wheels: readonly Wheel[]; tracks?: readonly Position[]; headlightMount: Position | null;
  steering: number; collider: { halfWidth: number; halfLength: number };
  camera: { distance: number; height: number; z: number }; colors: readonly PackColor[];
};

function packVehicle(id: string, saveId: number, label: string, dimensions: CarDimensions, wheels: readonly Wheel[],
  headlightMount: Position | null, options: { category?: VehicleClass; tracks?: readonly Position[] } = {}): PackModel {
  const [width, height, length] = dimensions;
  const { category = 'car', tracks } = options;
  return {
    id, saveId, file: `car/models/${id}.local.glb`, category, dimensions, wheels, tracks, widthScale: 1, headlightMount,
    steering: vehicleClasses[category].steering,
    collider: { halfWidth: width / 2 + (tracks ? 0.27 : 0.14), halfLength: length / 2 + 0.06 },
    camera: { distance: Math.max(6.15, length + 1.5), height: 0.92 + height * 0.18, z: -0.55 },
    colors: [{ label, paint: null }],
  };
}

export const pilotSedan = {
  ...packVehicle('Car.001', 1, 'Bakır sedan', [1.6823, 1.544, 4.2869], [
    ...axleWheels([0.6232, 0.3286, -1.4405, 0.32856]), ...axleWheels([0.6032, 0.3286, 0.9961, 0.32856]),
  ], [0.46, 0.79, -2.11]),
  sourceFile: sedanPackFile,
  file: 'car/pilot-sedan.local.glb',
  widthScale: 0.94,
  collider: { halfWidth: vehicleSpecs[0].halfWidth, halfLength: vehicleSpecs[0].halfLength },
  colors: [{ label: 'Bakır sedan', paint: null }, { label: 'Petrol mavisi sedan', paint: '#245a72' }],
} as const;

// Slots 1–6 belong to the original fleet. Additional save IDs remain stable when assets are unavailable.
export const extraSedans = [
  packVehicle('Car.002', 7, 'Lacivert sedan', [1.7897, 1.544, 4.4092], [
    ...axleWheels([0.7222, 0.3286, -1.3793, 0.3271]), ...axleWheels([0.7518, 0.3286, 1.0573, 0.3286]),
  ], [0.49, 0.79, -2.07]),
  packVehicle('Car.003', 8, 'Kırmızı spor sedan', [1.7897, 1.511, 3.8124], [
    ...axleWheels([0.6893, 0.3366, -1.2023, 0.3366]), ...axleWheels([0.713, 0.3376, 0.9041, 0.3347]),
  ], [0.49, 0.70, -1.86]),
  packVehicle('Car.004', 9, 'Mor seyahat sedanı', [1.7897, 1.8801, 4.2854], [
    ...axleWheels([0.6748, 0.3297, -1.4658, 0.3296]), ...axleWheels([0.6417, 0.3297, 0.9708, 0.3286]),
  ], [0.49, 0.82, -2.09]),
  packVehicle('Car.005', 10, 'Pembe sedan', [1.7897, 1.544, 4.3894], [
    ...axleWheels([0.663, 0.3286, -1.4313, 0.3286]), ...axleWheels([0.6417, 0.3286, 1.0053, 0.3286]),
  ], [0.49, 0.79, -2.08]),
  packVehicle('Car.006', 11, 'Yıpranmış sedan', [1.7641, 1.5149, 4.2778], [
    { position: [-0.6352, 0.3538, -1.4283], radius: 0.3538 }, { position: [0.6622, 0.3149, -1.4367], radius: 0.3149 },
    { position: [-0.6303, 0.3367, 1.0009], radius: 0.3367 }, { position: [0.6392, 0.3347, 0.9996], radius: 0.3347 },
  ], null),
  packVehicle('Car.007', 12, 'Siyah limuzin', [1.7897, 1.544, 5.5955], [
    ...axleWheels([0.663, 0.3286, -2.0884, 0.3286]), ...axleWheels([0.6417, 0.3286, 1.784, 0.3286]),
  ], [0.49, 0.79, -2.76], { category: 'large' }),
  packVehicle('Car.008', 13, 'Kırmızı modifiyeli sedan', [1.7897, 1.551, 4.2659], [
    ...axleWheels([0.6251, 0.3365, -1.3504, 0.3353]), ...axleWheels([0.6719, 0.3347, 1.0759, 0.3347]),
  ], [0.49, 0.79, -2.05]),
  packVehicle('Car.010', 14, 'Bej paletli sedan', [1.8346, 1.6418, 4.378], [], [0.49, 0.89, -2.07], {
    tracks: [[-0.8143, 0.2977, -1.3742], [0.8143, 0.2977, -1.3742], [-0.8143, 0.2977, 1.0568], [0.8143, 0.2977, 1.0568]],
  }),
  packVehicle('Car.011', 15, 'Yeşil paletli sedan', [1.7953, 1.9366, 4.2524], [], [0.50, 0.95, -2.145], {
    tracks: [[-0.708, 0.2977, -1.4026], [0.708, 0.2977, -1.4026], [-0.708, 0.2977, 1.0284], [0.708, 0.2977, 1.0284]],
  }),
  packVehicle('Car.013', 16, 'Yeşil özel sedan', [1.7991, 1.991, 4.2869], [
    ...axleWheels([0.663, 0.3286, -1.4405, 0.3286]), ...axleWheels([0.6417, 0.3286, 0.9961, 0.3286]),
  ], [0.49, 0.79, -2.11]),
] as const;

export type FleetChoice = { key: string; label: string; category: VehicleClass; model?: PackModel };
export const fleetChoices: readonly FleetChoice[] = [
  { key: 'cars/sedan', label: vehicleSpecs[0].label, category: 'car' },
  { key: 'cars/suv-luxury', label: vehicleSpecs[1].label, category: 'large' },
  { key: 'cars/van', label: vehicleSpecs[2].label, category: 'large' },
  ...extraSedans.map(model => ({ key: model.id, label: model.colors[0].label, category: model.category, model })),
];

export function sedanSpec(model: PackModel, appearance = true): VehicleSpec {
  const standard = model.category === 'large' ? vehicleSpecs[1] : vehicleSpecs[0];
  const axles = model.tracks ?? model.wheels.map(wheel => wheel.position);
  const wheelbase = (axles[2][2] + axles[3][2] - axles[0][2] - axles[1][2]) * 0.5;
  const spec = { ...standard, ...model.collider, asset: appearance ? model.id : standard.asset, label: model.colors[0].label,
    height: model.dimensions[1], wheelbase, doorZ: -0.48 - (model.dimensions[2] - 4.3) * 0.45 };
  if (appearance) return spec;

  // Keep a restored vehicle's footprint when its local GLB is missing.
  const x = spec.halfWidth / standard.halfWidth;
  const y = spec.height / standard.height;
  const z = spec.halfLength / standard.halfLength;
  const [lampX, lampY, lampZ] = standard.headlightMount;
  return { ...spec, scaleX: standard.scaleX * x, scaleY: standard.scaleY * y, scaleZ: standard.scaleZ * z,
    wheelRadius: standard.wheelRadius * y, modelOffsetZ: standard.modelOffsetZ * z,
    headlightMount: [lampX * x, lampY * y, lampZ * z] };
}

export type GraphicsQuality = 'low' | 'medium' | 'high';
export type ShadowQuality = 'off' | 'soft' | 'high';

export const graphicsPresets = {
  low: { resolution: 0.72, shadows: 'off', details: false },
  medium: { resolution: 0.88, shadows: 'soft', details: true },
  high: { resolution: 1, shadows: 'high', details: true },
} as const satisfies Record<GraphicsQuality, { resolution: number; shadows: ShadowQuality; details: boolean }>;
