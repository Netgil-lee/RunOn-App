import {
  formatMyEventDate,
  formatMyEventWhen,
  sortEventsByStartAsc,
  sortEventsByStartDesc,
  getEventParticipantCount,
} from '../utils/myEventList';

describe('myEventList', () => {
  // 2026-11-24 (화) 10:00
  const now = new Date(2026, 10, 24, 10, 0);

  test('날짜 문구', () => {
    expect(formatMyEventDate(new Date(2026, 10, 21, 7, 0))).toBe('11월 21일 (토)');
  });

  test('예정 모임 시각 문구', () => {
    expect(formatMyEventWhen(new Date(2026, 10, 24, 20, 0), now)).toBe('오늘 20:00');
    expect(formatMyEventWhen(new Date(2026, 10, 25, 6, 30), now)).toBe('내일 06:30');
    expect(formatMyEventWhen(new Date(2026, 10, 28, 19, 30), now)).toBe('토 19:30');
    expect(formatMyEventWhen(new Date(2026, 11, 5, 7, 0), now)).toBe('12월 5일 (토) 07:00');
    // 이미 지난 날짜는 요일만 쓰면 헷갈리므로 날짜를 다 쓴다
    expect(formatMyEventWhen(new Date(2026, 10, 22, 7, 0), now)).toBe('11월 22일 (일) 07:00');
  });

  test('시작 순 정렬, 날짜를 못 읽는 모임은 맨 뒤', () => {
    const events = [
      { id: 'c', date: '2026-12-01', time: '오전 7:00' },
      { id: 'x', date: '미정', time: '' },
      { id: 'a', date: '2026년 11월 25일', time: '19:00' },
      { id: 'b', date: '2026-11-25', time: '오후 8:00' },
    ];
    expect(sortEventsByStartAsc(events).map((e) => e.id)).toEqual(['a', 'b', 'c', 'x']);
    expect(sortEventsByStartDesc(events).map((e) => e.id)).toEqual(['c', 'b', 'a', 'x']);
    expect(sortEventsByStartAsc(null)).toEqual([]);
  });

  test('참여 인원 수', () => {
    expect(getEventParticipantCount({ participants: ['a', 'b'] })).toBe(2);
    expect(getEventParticipantCount({ participants: 3 })).toBe(3);
    expect(getEventParticipantCount({})).toBe(0);
  });
});
