export const gameConfig = {
  startingMoney: 0,
  deliveryReward: 50,
  customerInterval: 2.8,
  pickupDelays: [14, 32, 38],
  parkingHold: 0.55,
  stoppedSpeed: 0.18,
  parkingAngle: 13 * Math.PI / 180,
  fixedStep: 1 / 90,
  maximumFrame: 0.08,
  environment: {
    dayStartHour: 6,
    dayEndHour: 22,
    initialHour: 8,
    cycleSeconds: 300,
    morningEndHour: 11,
    noonEndHour: 17,
    rainyWindows: [[76, 128], [216, 268]],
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
  markers: { roofClearance: 0.24, returnBayHeight: 0.45 },
  playerStart: { x: 4.68, z: 5.93, yaw: -1.38, pitch: -0.04 },
} as const;

// Dimensions and axle positions correspond to the transformed Kenney GLB meshes, in metres.
export const vehicleSpecs = [
  { asset: 'sedan', label: 'Mercan sedan', scaleX: 1.26, scaleY: 1.19, scaleZ: 1.72,
    modelOffsetZ: -0.043, halfWidth: 0.95, halfLength: 2.20, height: 1.55,
    wheelbase: 2.27, wheelRadius: 0.357, doorZ: -0.48, maxSpeed: 11.1, acceleration: 5.3 },
  { asset: 'suv-luxury', label: 'Altın SUV', scaleX: 1.38, scaleY: 1.37, scaleZ: 1.66,
    modelOffsetZ: 0.042, halfWidth: 1.04, halfLength: 2.37, height: 1.78,
    wheelbase: 2.52, wheelRadius: 0.411, doorZ: -0.54, maxSpeed: 10.2, acceleration: 4.7 },
  { asset: 'van', label: 'Mavi minibüs', scaleX: 1.37, scaleY: 1.51, scaleZ: 1.74,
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
