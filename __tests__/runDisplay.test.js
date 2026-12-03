import { splitDistance, paceDisplay, formatDurationShort, weekProgress } from '../utils/runDisplay';

describe('runDisplay', () => {
  test('splitDistance: 1km 미만은 m, 이상은 km', () => {
    expect(splitDistance(342)).toEqual({ value: '342', unit: 'm' });
    expect(splitDistance(5020)).toEqual({ value: '5.02', unit: 'km' });
    expect(splitDistance(undefined)).toEqual({ value: '0', unit: 'm' });
  });

  test('paceDisplay', () => {
    expect(paceDisplay('6:11/km')).toBe('6\'11"');
    expect(paceDisplay('--:--/km')).toBe('--');
    expect(paceDisplay('0:00/km')).toBe('--');
    expect(paceDisplay(undefined)).toBe('--');
  });

  test('formatDurationShort', () => {
    expect(formatDurationShort(34)).toBe('34s');
    expect(formatDurationShort(1864)).toBe('31m 4s');
    expect(formatDurationShort(3 * 3600 + 21 * 60 + 5)).toBe('3h 21m');
  });

  test('weekProgress: 방금 달린 거리와 그 전 거리를 나눈다', () => {
    const p = weekProgress({ weekMeters: 17400, goalKm: 20, runMeters: 5000 });
    expect(p.ratio).toBeCloseTo(0.87);
    expect(p.earlierRatio).toBeCloseTo(0.62);
    expect(p.remainingKm).toBeCloseTo(2.6);
  });

  test('weekProgress: 주간 합계가 방금 기록을 아직 못 담았거나 목표를 넘은 경우', () => {
    const stale = weekProgress({ weekMeters: 0, goalKm: 20, runMeters: 5000 });
    expect(stale.totalKm).toBe(5);
    expect(stale.earlierRatio).toBe(0);
    const over = weekProgress({ weekMeters: 30000, goalKm: 20, runMeters: 5000 });
    expect(over.ratio).toBe(1);
    expect(over.remainingKm).toBe(0);
    expect(weekProgress({ weekMeters: 1000, goalKm: 0 }).ratio).toBe(0);
  });
});
