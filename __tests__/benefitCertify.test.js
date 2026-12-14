import { parseBenefitUrl, getCertifyStatus, getRecordKey } from '../utils/benefitCertify';

const now = new Date(2026, 11, 14, 19);
const record = (hoursAgo, km) => ({
  startTime: new Date(now.getTime() - hoursAgo * 3600 * 1000).toISOString(),
  raw: { distanceMeters: km * 1000 },
});

describe('parseBenefitUrl', () => {
  it('가게 QR 링크를 읽는다', () => {
    expect(parseBenefitUrl('runon://benefit/cafes/abc123')).toEqual({ placeType: 'cafes', placeId: 'abc123' });
    expect(parseBenefitUrl('com.runon.app://benefit/foods/x%20y?a=1')).toEqual({ placeType: 'foods', placeId: 'x y' });
  });
  it('다른 링크는 null', () => {
    expect(parseBenefitUrl('runon://event/abc')).toBeNull();
    expect(parseBenefitUrl('runon://benefit/shops/abc')).toBeNull();
    expect(parseBenefitUrl(null)).toBeNull();
  });
});

describe('getCertifyStatus', () => {
  it('오늘 달렸고 최소 거리를 넘으면 인증 가능', () => {
    expect(getCertifyStatus(record(2, 3.2), { minKm: 3, now })).toEqual({ ok: true, reason: '' });
  });
  it('어제 기록은 안 된다', () => {
    expect(getCertifyStatus(record(26, 5), { minKm: 3, now }).ok).toBe(false);
  });
  it('최소 거리보다 짧으면 안 된다', () => {
    expect(getCertifyStatus(record(2, 2.9), { minKm: 3, now })).toEqual({ ok: false, reason: '3km보다 짧아요' });
  });
  it('혜택 문구에 거리가 없으면 거리는 따지지 않는다', () => {
    expect(getCertifyStatus(record(2, 0.5), { minKm: null, now }).ok).toBe(true);
  });
  it('이 가게에서 이미 쓴 기록은 안 된다', () => {
    const r = record(2, 5);
    expect(getCertifyStatus(r, { minKm: 3, usedKeys: new Set([getRecordKey(r)]), now }).ok).toBe(false);
  });
});
