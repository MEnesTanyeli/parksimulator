import { gameConfig, upgrades, vehicleClasses, type Upgrade, type VehicleClass } from '../config.ts';
import type { ShiftCheckpoint } from './CustomerManager.ts';
import { resolveService, rollTip, type Service } from './ServiceRules.ts';

export interface LedgerEntry {
  day: number;
  kind: 'delivery' | 'lost' | 'upgrade' | 'wage';
  customer?: number;
  upgrade?: Upgrade;
  price?: number;
  fee: number;
  tip: number;
  damage: number;
  compensation: number;
  extras: number;
  wage: number;
  xp: number;
  satisfaction: number;
}

interface SaveData {
  version: 2;
  balance: number;
  xp: number;
  day: number;
  nextId: number;
  owned: Upgrade[];
  assistant: boolean;
  assistantWorked: boolean;
  shiftFinished: boolean;
  ledger: LedgerEntry[];
  active?: ShiftCheckpoint;
}

export const saveKey = 'parking-empire-business';

function readSave(raw: string | null): SaveData {
  const initial: SaveData = { version: 2, balance: gameConfig.startingMoney, xp: 0, day: 1, nextId: 1,
    owned: [], assistant: false, assistantWorked: false, shiftFinished: false, ledger: [] };
  if (!raw) return initial;
  try {
    const save = JSON.parse(raw);
    if (!save || ![1, 2].includes(save.version) || !Number.isFinite(save.balance)) return initial;
    const ledger: LedgerEntry[] = Array.isArray(save.ledger) ? save.ledger : [];
    const owned = Object.keys(upgrades).filter(key => Array.isArray(save.owned) && save.owned.includes(key)) as Upgrade[];
    return { ...initial, balance: save.balance, xp: Math.max(0, Number(save.xp) || 0),
      day: Math.max(1, Math.floor(Number(save.day) || 1)), owned,
      nextId: ledger.reduce((next, row) => Math.max(next, (row.customer ?? 0) + 1), Math.max(1, Number(save.nextId) || 1)),
      ledger, assistant: owned.includes('assistant') && !!save.assistant,
      assistantWorked: !!save.assistantWorked, shiftFinished: !!save.shiftFinished,
      active: save.version === 2 && Array.isArray(save.active?.jobs) ? save.active : undefined };
  } catch {
    return initial;
  }
}

export function levelForXp(xp: number): number {
  return Math.max(1, gameConfig.progression.xpThresholds.filter(threshold => xp >= threshold).length);
}

export class EconomyManager {
  private readonly data: SaveData;
  private readonly completed: Set<number>;
  private readonly storage?: Pick<Storage, 'getItem' | 'setItem'>;
  private readonly key: string;
  saveFailed = false;

  constructor(storage?: Pick<Storage, 'getItem' | 'setItem'>, key = saveKey) {
    this.storage = storage;
    this.key = key;
    let raw = null;
    try { raw = storage?.getItem(key) ?? null; } catch { this.saveFailed = true; }
    this.data = readSave(raw);
    this.completed = new Set(this.data.ledger.flatMap(entry => entry.customer === undefined ? [] : [entry.customer]));
  }

  get balance() { return this.data.balance; }
  get xp() { return this.data.xp; }
  get day() { return this.data.day; }
  get level() { return levelForXp(this.xp); }
  get assistant() { return this.data.assistant; }
  get finished() { return this.data.shiftFinished; }
  get active() { return this.data.active; }

  owns(upgrade: Upgrade): boolean { return this.data.owned.includes(upgrade); }
  allocateCustomer(): number { return this.data.nextId++; }

  checkpoint(active: ShiftCheckpoint): void {
    this.data.active = active;
    this.persist();
  }

  private persist(): void {
    try { this.storage?.setItem(this.key, JSON.stringify(this.data)); this.saveFailed = false; }
    catch { this.saveFailed = true; }
  }

  private entry(kind: LedgerEntry['kind']): LedgerEntry {
    return { day: this.day, kind, fee: 0, tip: 0, damage: 0, compensation: 0, extras: 0, wage: 0, xp: 0, satisfaction: 0 };
  }

  payDelivery(customer: number, category: VehicleClass = 'car', service?: Service, random = Math.random): number {
    const receipt = this.settle(customer, category, service, random);
    if (!receipt) return 0;
    this.persist();
    return receipt.fee;
  }

  settle(customer: number, category: VehicleClass, service?: Service, random = Math.random): LedgerEntry | undefined {
    if (this.completed.has(customer)) return;
    const receipt = { ...this.entry('delivery'), customer, fee: vehicleClasses[category].fee };
    if (service) {
      const result = resolveService(service, this.level, this.owns('camera'));
      Object.assign(receipt, { tip: rollTip(result.chance, random(), random()), damage: result.deduction,
        compensation: result.compensation, xp: result.xp, satisfaction: result.satisfaction });
      if (this.owns('vending') && random() < gameConfig.service.vendingChance) receipt.extras = gameConfig.service.vendingIncome;
    }
    this.record(receipt);
    return receipt;
  }

  lose(customer: number): void {
    if (!this.completed.has(customer)) this.record({ ...this.entry('lost'), customer });
  }

  private record(entry: LedgerEntry): void {
    if (entry.customer !== undefined) this.completed.add(entry.customer);
    this.data.ledger.push(entry);
    this.data.balance += entry.fee + entry.tip + entry.extras - entry.damage - entry.compensation - entry.wage;
    this.data.xp += entry.xp;
  }

  buy(upgrade: Upgrade): boolean {
    const offer = upgrades[upgrade];
    if (!offer || this.owns(upgrade) || this.level < offer.level || this.balance < offer.price) return false;
    this.data.owned.push(upgrade);
    this.data.balance -= offer.price;
    this.data.ledger.push({ ...this.entry('upgrade'), upgrade, price: offer.price });
    if (upgrade === 'assistant') this.setAssistant(true);
    else this.persist();
    return true;
  }

  setAssistant(active: boolean): void {
    if (!this.owns('assistant')) return;
    this.data.assistant = active;
    if (active && !this.finished) this.data.assistantWorked = true;
    this.persist();
  }

  finishShift(): void {
    if (this.finished) return;
    this.data.shiftFinished = true;
    if (this.data.assistantWorked) this.record({ ...this.entry('wage'), wage: gameConfig.service.assistantWage });
    this.persist();
  }

  nextShift(): void {
    if (!this.finished) return;
    this.data.day++;
    this.data.shiftFinished = false;
    this.data.assistantWorked = this.assistant;
    this.data.active = undefined;
    this.persist();
  }

  report() {
    let served = 0, lost = 0, revenue = 0, tips = 0, expenses = 0, extras = 0, wages = 0, xp = 0, satisfaction = 0;
    for (const row of this.data.ledger) {
      if (row.day !== this.day) continue;
      if (row.kind === 'delivery') served++;
      if (row.kind === 'lost') lost++;
      revenue += row.fee;
      tips += row.tip;
      expenses += row.damage + row.compensation;
      extras += row.extras;
      wages += row.wage;
      xp += row.xp;
      satisfaction += row.satisfaction;
    }
    return { served, lost, revenue, tips, expenses, extras, wages, xp,
      satisfaction: served + lost ? Math.round(satisfaction / (served + lost)) : null,
      net: revenue + tips + extras - expenses - wages };
  }
}
