import { upgrades, type Upgrade } from '../config.ts';
import type { EconomyManager } from '../customers/EconomyManager.ts';
import { complaintEvidence, damageLabels, type Service } from '../customers/ServiceRules.ts';
import { shiftHour, shiftTime } from '../world/ShiftClock.ts';

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const currency = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'USD', maximumFractionDigits: 2, minimumFractionDigits: 0 });
export const dollars = (value: number) => currency.format(value);

export class BusinessUI {
  private readonly shopDialog = get<HTMLDialogElement>('shop-dialog');
  private readonly complaintDialog = get<HTMLDialogElement>('complaint-dialog');
  private readonly reportDialog = get<HTMLDialogElement>('report-dialog');
  private readonly items = get('shop-items');

  constructor(private readonly economy: EconomyManager,
    private readonly buy: (upgrade: Upgrade) => void,
    private readonly setAssistant: (active: boolean) => void,
    resolve: (decision: 'pay' | 'reject') => void,
    next: () => void) {
    get('open-shop').addEventListener('click', () => this.openShop());
    get('complaint-pay').addEventListener('click', () => { this.complaintDialog.close(); resolve('pay'); });
    get('complaint-deny').addEventListener('click', () => { this.complaintDialog.close(); resolve('reject'); });
    get('next-shift').addEventListener('click', () => { this.reportDialog.close(); next(); });
    for (const dialog of [this.complaintDialog, this.reportDialog]) {
      dialog.addEventListener('cancel', event => event.preventDefault());
    }
  }

  private openShop(): void {
    this.drawShop();
    if (!this.shopDialog.open) this.shopDialog.showModal();
  }

  private drawShop(): void {
    const { balance, level } = this.economy;
    get('shop-balance').textContent = dollars(balance);
    get('expansion-status').textContent = level === 10 ? 'İkinci otopark satın alma hakkı açıldı.' : 'İkinci otopark satın alma hakkı 10. seviyede açılır.';
    this.items.replaceChildren();
    for (const key of Object.keys(upgrades) as Upgrade[]) {
      const offer = upgrades[key];
      const owned = this.economy.owns(key);
      const card = document.createElement('article');
      card.className = 'shop-card';
      const icon = document.createElement('span');
      icon.className = 'shop-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = offer.icon;
      const title = document.createElement('h3');
      title.textContent = offer.label;
      const detail = document.createElement('p');
      detail.textContent = offer.description;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button ghost';
      button.dataset.upgrade = key;
      const staff = key === 'assistant' && owned;
      button.textContent = staff ? (this.economy.assistant ? 'Vardiyadan çıkar' : 'Vardiyaya al')
        : owned ? 'Kurulu' : level < offer.level ? 'Seviye ' + offer.level + ' · ' + dollars(offer.price)
          : balance < offer.price ? dollars(offer.price) + ' gerekli' : dollars(offer.price) + ' · Satın al';
      button.disabled = !staff && (owned || level < offer.level || balance < offer.price);
      button.addEventListener('click', () => {
        if (staff) this.setAssistant(!this.economy.assistant);
        else this.buy(key);
        this.drawShop();
        const control = this.items.querySelector<HTMLButtonElement>('[data-upgrade="' + key + '"]');
        if (!control?.disabled) control?.focus();
        else this.shopDialog.querySelector<HTMLButtonElement>('form button')?.focus();
      });
      card.append(icon, title, detail, button);
      this.items.append(card);
    }
  }

  complaint(service: Service, vehicle: string): void {
    const complaint = service.complaint!;
    get('complaint-description').textContent = vehicle + ' sahibi teslim sırasında yeni hasar olduğunu söylüyor.';
    get('complaint-pay').textContent = dollars(complaint.amount) + ' · Tazminat öde';
    const evidence = get<HTMLDetailsElement>('camera-evidence');
    evidence.hidden = !this.economy.owns('camera');
    evidence.open = false;
    const records = get('camera-records');
    records.replaceChildren();
    if (!evidence.hidden) {
      const status = complaintEvidence(service);
      const lines = [service.entryRecorded ? 'Giriş: ' + (service.entryDamage ? damageLabels[service.entryDamage] + ' hasar vardı.' : 'Hasar yoktu.')
        : 'Giriş anı kayıtlı değil.',
      status === 'clear' ? 'Karşılaştırma: Otoparkta yeni hasar kaydı yok.'
        : status === 'damage' ? 'Karşılaştırma: Otoparkta yeni hasar kaydedildi.'
          : 'Karşılaştırma: Kamera kaydı karar vermek için yetersiz.'];
      for (const impact of service.impacts.filter(entry => entry.recorded)) {
        lines.push(shiftTime(shiftHour(impact.time)) + ' · ' + damageLabels[impact.severity] + ' darbe · ' + dollars(impact.cost));
      }
      for (const line of lines) {
        const row = document.createElement('p');
        row.textContent = line;
        records.append(row);
      }
    }
    if (!this.complaintDialog.open) this.complaintDialog.showModal();
  }

  report(): void {
    const report = this.economy.report();
    get('report-title').textContent = this.economy.day + '. gün · Vardiya raporu';
    const rows = get('report-rows');
    rows.replaceChildren();
    const values = [
      ['Hizmet verilen müşteriler', report.served], ['Kaybedilen müşteriler', report.lost],
      ['Toplam ciro', dollars(report.revenue + report.tips + report.extras)], ['Bahşişler', dollars(report.tips)],
      ['Hasar ve şikâyet masrafları', dollars(report.expenses)], ['Ek hizmet gelirleri', dollars(report.extras)],
      ['Personel giderleri', dollars(report.wages)], ['Net kazanç', dollars(report.net)],
      ['Müşteri memnuniyeti', report.satisfaction === null ? '—' : '%' + report.satisfaction], ['Kazanılan XP', report.xp],
    ];
    for (const [label, value] of values) {
      const name = document.createElement('dt');
      const amount = document.createElement('dd');
      name.textContent = String(label);
      amount.textContent = String(value);
      rows.append(name, amount);
    }
    if (!this.reportDialog.open) this.reportDialog.showModal();
  }
}
