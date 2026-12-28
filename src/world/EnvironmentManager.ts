import { gameConfig } from '../config.ts';
import { shiftHour, shiftTime } from './ShiftClock.ts';

export type DayPart = 'morning' | 'noon' | 'evening';
export type Weather = 'sunny' | 'rainy';

export class EnvironmentManager {
  private elapsed = 0;

  get hour(): number {
    return shiftHour(this.elapsed);
  }

  get timeLabel(): string {
    return shiftTime(this.hour);
  }

  get dayPart(): DayPart {
    const { morningEndHour, noonEndHour } = gameConfig.environment;
    if (this.hour < morningEndHour) return 'morning';
    if (this.hour < noonEndHour) return 'noon';
    return 'evening';
  }

  get weather(): Weather {
    const { rainyWindows, cycleSeconds, weatherOffset } = gameConfig.environment;
    const phase = (this.elapsed + weatherOffset) % cycleSeconds;
    return rainyWindows.some(([start, end]) => phase >= start && phase < end) ? 'rainy' : 'sunny';
  }

  setTime(seconds: number): void { this.elapsed = seconds; }
}
