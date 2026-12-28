import { gameConfig } from '../config.ts';

export class EconomyManager {
  private readonly paid = new Set<number>();
  balance: number = gameConfig.startingMoney;

  payDelivery(customerId: number): number {
    if (this.paid.has(customerId)) return 0;
    this.paid.add(customerId);
    this.balance += gameConfig.deliveryReward;
    return gameConfig.deliveryReward;
  }
}
