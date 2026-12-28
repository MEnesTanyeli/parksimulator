import { gameConfig, vehicleClasses, type VehicleClass } from '../config.ts';
import { clamp } from '../math.ts';

export type DamageSeverity = 'light' | 'medium' | 'heavy';
export const damageLabels = { light: 'Hafif', medium: 'Orta', heavy: 'Ağır' } as const;
export interface Impact {
  time: number;
  severity: DamageSeverity;
  cost: number;
  speed: number;
  recorded: boolean;
}
export interface Complaint {
  amount: number;
  decision?: 'pay' | 'reject';
}
export interface Service {
  patience: number;
  intakeWait: number;
  returnWait: number;
  quality: number;
  entryDamage: DamageSeverity | null;
  entryRecorded: boolean;
  impacts: Impact[];
  complaint?: Complaint;
  complaintChecked: boolean;
}

export function damageAt(speed: number, category: VehicleClass, time: number, recorded: boolean): Impact | null {
  const rows = gameConfig.service.damage;
  const index = rows.filter(([threshold]) => speed >= threshold).length - 1;
  const severities = ['light', 'medium', 'heavy'] as const;
  if (index < 0) return null;
  return { time, speed, severity: severities[index], cost: rows[index][1] * vehicleClasses[category].damageMultiplier, recorded };
}

export function qualityLabel(score: number): string {
  const [normal, good, perfect] = gameConfig.service.qualityBands;
  return score >= perfect ? 'Kusursuz' : score >= good ? 'İyi' : score >= normal ? 'Normal' : 'Hatalı';
}

export function newDamage(service: Service): number {
  return service.impacts.reduce((sum, event) => sum + event.cost, 0);
}

export function complaintEvidence(service: Service): 'damage' | 'clear' | 'partial' {
  if (service.impacts.some(event => event.recorded)) return 'damage';
  if (service.entryRecorded && service.impacts.length === 0) return 'clear';
  return 'partial';
}

export function makeComplaint(service: Service, random: number): Complaint | undefined {
  const cost = newDamage(service);
  const chances = gameConfig.service.complaintChance;
  if (random >= (cost ? chances.actual : chances.unfounded)) return;
  return { amount: cost || gameConfig.service.unfoundedClaim };
}

export function resolveService(service: Service, level: number, hasCamera: boolean) {
  const [intake, pickup] = gameConfig.service.patience[service.patience];
  const [normal, good, perfect] = gameConfig.service.qualityBands;
  const fast = Math.max(service.intakeWait / intake, service.returnWait / pickup) <= gameConfig.service.fastWaitRatio;
  const late = service.returnWait >= pickup;
  const damage = newDamage(service);
  const decision = service.complaint?.decision;
  const provenClear = hasCamera && complaintEvidence(service) === 'clear';
  const compensation = decision === 'pay' ? service.complaint!.amount : 0;
  const deduction = Math.max(0, damage - compensation);
  const waitPenalty = level >= 3 ? Math.min(30, 8 * service.intakeWait / intake + 12 * service.returnWait / pickup + (late ? 8 : 0)) : 0;
  const disputePenalty = decision === 'reject' && !provenClear ? (damage ? 18 : 10) : 0;
  const satisfaction = Math.round(clamp(55 + service.quality * 0.45 - waitPenalty
    - Math.min(38, damage) - disputePenalty + (decision === 'pay' && damage ? 7 : 0), 0, 100));
  let tier = 0;
  if (level >= 2 && !damage && service.quality >= normal) {
    tier = service.quality >= perfect && fast && !disputePenalty ? 3
      : service.quality >= good && !late && !disputePenalty ? 2 : 1;
  }
  if (late) tier = Math.max(0, tier - 1);
  return { satisfaction, compensation, deduction, chance: gameConfig.service.tipChances[tier],
    xp: service.quality >= perfect && !damage ? gameConfig.progression.perfectXp : gameConfig.progression.normalXp };
}

export function rollTip(chance: number, roll: number, amountRoll: number): number {
  if (roll >= chance) return 0;
  let weight = amountRoll * 100;
  for (const [amount, share] of gameConfig.service.tips) {
    weight -= share;
    if (weight < 0) return amount;
  }
  return gameConfig.service.tips.at(-1)![0];
}
