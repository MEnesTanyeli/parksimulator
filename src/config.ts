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

// Dimensions and axle positions correspond to the transformed Kenney GLB meshes, in metres.
export const vehicleSpecs = [
  { asset: 'sedan', category: 'car', label: 'Mercan sedan', scaleX: 1.26, scaleY: 1.19, scaleZ: 1.72,
    modelOffsetZ: -0.043, halfWidth: 0.95, halfLength: 2.20, height: 1.55,
    wheelbase: 2.27, wheelRadius: 0.357, doorZ: -0.48, maxSpeed: 11.1, acceleration: 5.3 },
  { asset: 'suv-luxury', category: 'large', label: 'Altın SUV', scaleX: 1.38, scaleY: 1.37, scaleZ: 1.66,
    modelOffsetZ: 0.042, halfWidth: 1.04, halfLength: 2.37, height: 1.78,
    wheelbase: 2.52, wheelRadius: 0.411, doorZ: -0.54, maxSpeed: 10.2, acceleration: 4.7 },
  { asset: 'van', category: 'large', label: 'Mavi minibüs', scaleX: 1.37, scaleY: 1.51, scaleZ: 1.74,
    modelOffsetZ: -0.0435, halfWidth: 1.03, halfLength: 2.39, height: 2.04,
    wheelbase: 2.64, wheelRadius: 0.453, doorZ: -0.81, maxSpeed: 9.5, acceleration: 4.25 },
] as const;

export type VehicleSpec = (typeof vehicleSpecs)[number];
export type GraphicsQuality = 'low' | 'medium' | 'high';
export type ShadowQuality = 'off' | 'soft' | 'high';

export const graphicsPresets = {
  low: { resolution: 0.72, shadows: 'off', details: false },
  medium: { resolution: 0.88, shadows: 'soft', details: true },
  high: { resolution: 1, shadows: 'high', details: true },
} as const satisfies Record<GraphicsQuality, { resolution: number; shadows: ShadowQuality; details: boolean }>;
