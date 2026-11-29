import { getOpenStatus } from '../utils/openStatus';
import {
  formatDistanceLabel, withDistance, matchesEventFilter, matchesPlaceFilter, formatEventCardWhen,
} from '../utils/mapSheetList';

// 2026-11-23 은 월요일
const at = (hours, minutes = 0, day = 23) => new Date(2026, 10, day, hours, minutes);

describe('getOpenStatus', () => {
  const hours = {
    sunday: { closed: true },
    monday: { open: '09:00', close: '21:00' },
    tuesday: { open: '10:00', close: '21:00' },
    friday: { open: '18:00', close: '02:00' },
    saturday: '휴무',
  };

  it('영업 시간 안이면 영업 중과 마감 시각', () => {
    expect(getOpenStatus(hours, at(12))).toEqual({ isOpen: true, statusText: '영업 중', detail: '21:00 마감' });
  });

  it('오픈 전이면 오늘 오픈 시각', () => {
    expect(getOpenStatus(hours, at(8))).toEqual({ isOpen: false, statusText: '영업 종료', detail: '09:00 오픈' });
  });

  it('마감 후면 내일 오픈 시각', () => {
    expect(getOpenStatus(hours, at(22))).toEqual({ isOpen: false, statusText: '영업 종료', detail: '내일 10:00 오픈' });
  });

  it('휴무일', () => {
    expect(getOpenStatus(hours, at(12, 0, 22))).toEqual({ isOpen: false, statusText: '오늘 휴무', detail: '' });
  });

  it('자정을 넘기는 영업은 다음 날 새벽에도 영업 중', () => {
    // 금요일 18:00 ~ 토요일 02:00, 토요일은 휴무
    expect(getOpenStatus(hours, at(1, 0, 28))).toEqual({ isOpen: true, statusText: '영업 중', detail: '02:00 마감' });
    expect(getOpenStatus(hours, at(3, 0, 28)).isOpen).toBe(false);
  });

  it('문자열 범위와 한글 요일 키도 읽는다', () => {
    expect(getOpenStatus({ 월요일: '오전 9:00 - 오후 9:00' }, at(20)).detail).toBe('21:00 마감');
  });

  it('운영시간이 없거나 읽을 수 없으면 null', () => {
    expect(getOpenStatus(null, at(12))).toBeNull();
    expect(getOpenStatus({ monday: '문의' }, at(12))).toBeNull();
  });
});

describe('mapSheetList', () => {
  it('거리 문구', () => {
    expect(formatDistanceLabel(352)).toBe('350m');
    expect(formatDistanceLabel(2140)).toBe('2.1km');
    expect(formatDistanceLabel(null)).toBe('');
  });

  it('가까운 순으로 정렬하고 좌표 없는 항목은 뒤로', () => {
    const origin = { latitude: 37.5, longitude: 127.0 };
    const items = [
      { id: 'far', customMarkerCoords: { lat: 37.6, lng: 127.0 } },
      { id: 'none' },
      { id: 'near', coordinates: { latitude: 37.501, longitude: 127.0 } },
    ];
    expect(withDistance(items, origin).map(({ item }) => item.id)).toEqual(['near', 'far', 'none']);
    expect(withDistance(items, null).map(({ item }) => item.id)).toEqual(['far', 'none', 'near']);
  });

  it('모임 칩 필터', () => {
    const now = at(9);
    const today = { date: '2026-11-23', time: '19:00', distance: '5' };
    const saturday = { date: '2026년 11월 28일', time: '오전 7:00', distance: '10km' };
    expect(matchesEventFilter(today, 'today', now)).toBe(true);
    expect(matchesEventFilter(saturday, 'today', now)).toBe(false);
    expect(matchesEventFilter(saturday, 'weekend', now)).toBe(true);
    expect(matchesEventFilter(today, 'weekend', now)).toBe(false);
    expect(matchesEventFilter(today, 'short', now)).toBe(true);
    expect(matchesEventFilter(saturday, 'short', now)).toBe(false);
  });

  it('카페·푸드 칩 필터', () => {
    const now = at(12);
    const place = {
      operatingHours: { monday: { open: '09:00', close: '21:00' } },
      runningCertificationBenefit: '아메리카노 할인',
      createdAt: new Date(2026, 10, 10),
    };
    expect(matchesPlaceFilter(place, 'open', now)).toBe(true);
    expect(matchesPlaceFilter(place, 'new', now)).toBe(true);
    expect(matchesPlaceFilter(place, 'benefit', now)).toBe(true);
    expect(matchesPlaceFilter({ createdAt: new Date(2026, 5, 1) }, 'new', now)).toBe(false);
    expect(matchesPlaceFilter({}, 'open', now)).toBe(false);
  });

  it('카드 일시 문구', () => {
    const now = at(9);
    expect(formatEventCardWhen({ date: '2026-11-23', time: '19:00' }, now)).toBe('오늘 19:00');
    expect(formatEventCardWhen({ date: '2026-11-28', time: '07:00' }, now)).toBe('토 07:00');
    expect(formatEventCardWhen({ date: '2026-12-05', time: '07:00' }, now)).toBe('12월 5일 (토) 07:00');
    expect(formatEventCardWhen({ date: '11월 30일', time: '저녁' }, now)).toBe('11월 30일 저녁');
  });
});
