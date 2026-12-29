import type { Entity } from 'playcanvas';
import { gameConfig } from '../config.ts';
import { clamp, TAU } from '../math.ts';
import type { VehicleController } from '../vehicles/VehicleController.ts';

const tuning = gameConfig.vehicleAudio;
const sampleRate = 24_000;

interface AudioGraph {
  context: AudioContext;
  vehicleMix: GainNode;
  engineLoop: AudioBuffer;
  hornClip: AudioBuffer;
}

interface VehicleVoice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  panner: PannerNode;
}

function makeEngineLoop(context: AudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, sampleRate, sampleRate);
  const samples = buffer.getChannelData(0);
  let seed = 71279;
  let rumble = 0;
  for (let index = 0; index < samples.length; index++) {
    const time = index / sampleRate;
    const firing = TAU * 30 * time;
    const exhaust = 0.28 * Math.sin(firing) + 0.19 * Math.sin(2 * firing + 0.2)
      + 0.11 * Math.sin(3 * firing - 0.3) + 0.06 * Math.sin(4 * firing) + 0.04 * Math.sin(7 * firing);
    const vibration = 0.9 + 0.07 * Math.cos(TAU * 15 * time) + 0.03 * Math.sin(TAU * 4 * time);
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    rumble += (seed / 0x80000000 - 1 - rumble) * 0.12;
    const blend = Math.min(1, time * 50, (1 - time) * 50);
    samples[index] = exhaust * vibration + rumble * blend * 0.28;
  }
  return buffer;
}

function makeHornClip(context: AudioContext): AudioBuffer {
  const duration = tuning.hornDuration;
  const buffer = context.createBuffer(1, Math.round(duration * sampleRate), sampleRate);
  const samples = buffer.getChannelData(0);
  for (let index = 0; index < samples.length; index++) {
    const time = index / sampleRate;
    const settle = 0.24 * (1 - Math.exp(-48 * time));
    const low = TAU * (415 * time + settle);
    const high = TAU * (493 * time + settle);
    const tone = 0.35 * Math.sin(low) + 0.29 * Math.sin(high)
      + 0.14 * Math.sin(2 * low) + 0.10 * Math.sin(2 * high) + 0.06 * Math.sin(3 * low);
    const envelope = Math.min(1, time * 85, (duration - time) * 12);
    samples[index] = tone * envelope * (0.95 + 0.05 * Math.sin(TAU * 18 * time));
  }
  return buffer;
}

function playVehicleClip(graph: AudioGraph, vehicle: VehicleController, buffer: AudioBuffer, level: number, loop = false): VehicleVoice {
  const { context, vehicleMix } = graph;
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = loop;
  const gain = new GainNode(context, { gain: level });
  const panner = new PannerNode(context, {
    positionX: vehicle.x, positionY: vehicle.spec.height * 0.45, positionZ: vehicle.z,
    panningModel: 'equalpower', distanceModel: 'inverse', refDistance: tuning.referenceDistance, rolloffFactor: 1.35,
  });
  source.connect(gain).connect(panner).connect(vehicleMix);
  source.addEventListener('ended', () => { source.disconnect(); gain.disconnect(); panner.disconnect(); }, { once: true });
  source.start();
  return { source, gain, panner };
}

export class GameAudio {
  private graph: AudioGraph | null = null;
  private readonly engines = new Map<VehicleController, VehicleVoice>();

  unlock(): void {
    if (typeof AudioContext === 'undefined') return;
    if (!this.graph) {
      const context = new AudioContext();
      const vehicleMix = context.createGain();
      vehicleMix.connect(context.destination);
      this.graph = { context, vehicleMix, engineLoop: makeEngineLoop(context), hornClip: makeHornClip(context) };
    }
    const { context } = this.graph;
    if (context.state === 'suspended') void context.resume().catch(() => {});
    this.pauseVehicles(false);
  }

  pauseVehicles(paused: boolean): void {
    if (!this.graph) return;
    const { context, vehicleMix } = this.graph;
    vehicleMix.gain.setTargetAtTime(paused ? 0 : 1, context.currentTime, 0.035);
  }

  updateVehicles(camera: Entity, playerVehicle: VehicleController | null, npcVehicle: VehicleController | null, throttle: number): void {
    const graph = this.graph;
    if (!graph || graph.context.state !== 'running') return;
    const { listener, currentTime } = graph.context;
    const position = camera.getPosition();
    const forward = camera.forward;
    const up = camera.up;
    listener.positionX.value = position.x;
    listener.positionY.value = position.y;
    listener.positionZ.value = position.z;
    listener.forwardX.value = forward.x;
    listener.forwardY.value = forward.y;
    listener.forwardZ.value = forward.z;
    listener.upX.value = up.x;
    listener.upY.value = up.y;
    listener.upZ.value = up.z;

    for (const [vehicle, voice] of this.engines) {
      if (vehicle === playerVehicle || vehicle === npcVehicle) continue;
      voice.gain.gain.setTargetAtTime(0, currentTime, 0.04);
      voice.source.stop(currentTime + 0.20);
      this.engines.delete(vehicle);
    }
    if (playerVehicle) this.updateEngine(graph, playerVehicle, tuning.driverLevel, throttle);
    if (npcVehicle && npcVehicle !== playerVehicle) this.updateEngine(graph, npcVehicle, tuning.trafficLevel, 0);
  }

  private updateEngine(graph: AudioGraph, vehicle: VehicleController, level: number, throttle: number): void {
    const { context, engineLoop } = graph;
    let voice = this.engines.get(vehicle);
    if (!voice) {
      voice = playVehicleClip(graph, vehicle, engineLoop, 0, true);
      this.engines.set(vehicle, voice);
    }

    const pose = vehicle.viewPose;
    const speed = clamp(Math.abs(pose.speed) / vehicle.spec.maxSpeed, 0, 1);
    const idleRate = vehicle.spec.category === 'large' ? 0.84 : 1;
    const now = context.currentTime;
    voice.panner.positionX.value = pose.x;
    voice.panner.positionZ.value = pose.z;
    voice.source.playbackRate.setTargetAtTime(idleRate * (1 + 1.35 * speed + 0.18 * throttle), now, 0.09);
    voice.gain.gain.setTargetAtTime(level * (0.56 + 0.34 * speed + 0.10 * throttle), now, 0.08);
  }

  honk(vehicle: VehicleController): void {
    const graph = this.graph;
    if (!graph || graph.context.state !== 'running') return;
    playVehicleClip(graph, vehicle, graph.hornClip, tuning.hornLevel);
  }

  play(kind: 'park' | 'paid'): void {
    const context = this.graph?.context;
    if (!context || context.state !== 'running') return;
    const start = context.currentTime;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(kind === 'park' ? 0.14 : 0.17, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
    gain.connect(context.destination);

    const strike = context.createOscillator();
    strike.type = kind === 'park' ? 'sine' : 'triangle';
    strike.frequency.setValueAtTime(kind === 'park' ? 1030 : 1580, start);
    strike.frequency.exponentialRampToValueAtTime(kind === 'park' ? 720 : 1110, start + 0.095);
    strike.connect(gain);
    strike.start(start);
    strike.stop(start + 0.23);
    strike.addEventListener('ended', () => { strike.disconnect(); gain.disconnect(); }, { once: true });
  }
}
