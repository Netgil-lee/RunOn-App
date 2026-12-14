import {
  passesNear, simplifyRoute, getCourseProgress, parseBenefitMinKm,
} from '../utils/courseGeo';

// 위도 0.001도 ≈ 111m
const line = [
  { latitude: 37.5, longitude: 127.0 },
  { latitude: 37.51, longitude: 127.0 },
  { latitude: 37.52, longitude: 127.0 },
];

describe('passesNear', () => {
  it('가게에서 500m 안을 지나면 true', () => {
    expect(passesNear(line, { latitude: 37.51, longitude: 127.004 })).toBe(true); // 약 350m
  });
  it('500m 밖이면 false', () => {
    expect(passesNear(line, { latitude: 37.51, longitude: 127.01 })).toBe(false); // 약 880m
  });
  it('가게 좌표가 없으면 false', () => {
    expect(passesNear(line, null)).toBe(false);
  });
});

describe('simplifyRoute', () => {
  it('max 이하로 줄이고 처음과 끝을 유지', () => {
    const long = Array.from({ length: 2000 }, (_, i) => ({ latitude: 37 + i * 0.0001, longitude: 127 }));
    const out = simplifyRoute(long, 500);
    expect(out).toHaveLength(500);
    expect(out[0]).toEqual(long[0]);
    expect(out[499]).toEqual(long[1999]);
  });
  it('잘못된 좌표는 버린다', () => {
    expect(simplifyRoute([{ latitude: 'x', longitude: 1 }, ...line])).toHaveLength(3);
  });
});

describe('getCourseProgress', () => {
  it('코스 위에 있으면 벗어난 거리 0, 남은 거리는 끝까지', () => {
    const p = getCourseProgress({ latitude: 37.51, longitude: 127.0 }, line);
    expect(p.offMeters).toBeLessThan(1);
    expect(p.remainingMeters).toBeGreaterThan(1100);
    expect(p.remainingMeters).toBeLessThan(1120);
  });
  it('옆으로 벗어나면 그 거리만큼', () => {
    const p = getCourseProgress({ latitude: 37.505, longitude: 127.002 }, line); // 동쪽 약 176m
    expect(p.offMeters).toBeGreaterThan(150);
    expect(p.offMeters).toBeLessThan(200);
  });
  it('코스 좌표가 부족하면 null', () => {
    expect(getCourseProgress(line[0], [line[0]])).toBeNull();
  });
});

describe('parseBenefitMinKm', () => {
  it('문구에서 km 숫자를 읽는다', () => {
    expect(parseBenefitMinKm('3km 이상 달리면 아메리카노 1,000원 할인')).toBe(3);
    expect(parseBenefitMinKm('러닝 5.5 KM 인증 시 10% 할인')).toBe(5.5);
  });
  it('거리가 없으면 null', () => {
    expect(parseBenefitMinKm('러닝 인증 시 음료 10% 할인')).toBeNull();
    expect(parseBenefitMinKm(undefined)).toBeNull();
  });
});
