import { gameConfig } from '../config.ts';

export function shiftHour(seconds: number): number {
  const { open, close, nightClose, daylightSeconds } = gameConfig.shift;
  return Math.min(nightClose, open + seconds * (close - open) / daylightSeconds);
}

export function acceptsArrivals(seconds: number, lighting: boolean): boolean {
  return shiftHour(seconds) < (lighting ? gameConfig.shift.nightClose : gameConfig.shift.close);
}

export function shiftTime(hour: number): string {
  const minute = Math.floor(hour * 60);
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}
