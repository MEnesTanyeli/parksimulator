import { gameConfig } from '../config.ts';

export type DayPart = 'morning' | 'noon' | 'evening';
export type Weather = 'sunny' | 'rainy';

export class EnvironmentManager {
  private elapsed = (gameConfig.environment.initialHour - gameConfig.environment.dayStartHour)
    / (gameConfig.environment.dayEndHour - gameConfig.environment.dayStartHour)
    * gameConfig.environment.cycleSeconds;

  get hour(): number {
    const { dayStartHour, dayEndHour, cycleSeconds } = gameConfig.environment;
    return dayStartHour + this.elapsed / cycleSeconds * (dayEndHour - dayStartHour);
  }

  get timeLabel(): string {
    const totalMinutes = Math.floor(this.hour * 60) % (24 * 60);
    return `${String(Math.floor(totalMinutes / 60)).padStart(2, '0')}:${String(totalMinutes % 60).padStart(2, '0')}`;
  }

  get dayPart(): DayPart {
    const { morningEndHour, noonEndHour } = gameConfig.environment;
    if (this.hour < morningEndHour) return 'morning';
    if (this.hour < noonEndHour) return 'noon';
    return 'evening';
  }

  get weather(): Weather {
    const { rainyWindows } = gameConfig.environment;
    return rainyWindows.some(([start, end]) => this.elapsed >= start && this.elapsed < end) ? 'rainy' : 'sunny';
  }

  update(dt: number): void {
    this.elapsed = (this.elapsed + dt) % gameConfig.environment.cycleSeconds;
  }
}
