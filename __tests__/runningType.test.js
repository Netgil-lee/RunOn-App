import { judgeRunningType, RUNNING_TYPES } from '../utils/runningType';

const now = new Date(2026, 11, 14, 12); // 2026-12-14 월요일
const DAY = 24 * 60 * 60 * 1000;

// daysAgo일 전 hour시에 km를 paceSec(초/km)로 달린 기록
const run = (daysAgo, hour, km = 5, paceSec = 400) => {
  const start = new Date(now.getTime() - daysAgo * DAY);
  start.setHours(hour, 0, 0, 0);
  return { startTime: start.toISOString(), raw: { distanceMeters: km * 1000, durationSeconds: km * paceSec } };
};
const judge = (workouts, meetings = { meetingsThisMonth: 1, meetingsTotal: 3 }) =>
  judgeRunningType(workouts, { ...meetings, now });

describe('judgeRunningType', () => {
  it('최근 8주 기록이 5회 미만이면 null', () => {
    expect(judge([run(1, 6), run(2, 6), run(3, 6), run(4, 6), run(100, 6)])).toBeNull();
  });

  it('새벽에 주로 달리면 새벽 낭만형', () => {
    expect(judge([1, 3, 8, 10, 15].map((d) => run(d, 5)))).toBe('dawn');
  });

  it('매주 아침에 달리면 아침 꾸준형', () => {
    expect(judge([1, 8, 15, 22, 29, 36, 43].map((d) => run(d, 8)))).toBe('steady');
  });

  it('아침에 달려도 몇 주만 달렸으면 아침 꾸준형이 아니다', () => {
    expect(judge([1, 2, 3, 4, 8].map((d) => run(d, 8)))).not.toBe('steady');
  });

  it('저녁에 주로 달리면 퇴근후 야행형', () => {
    expect(judge([1, 2, 3, 8, 9].map((d) => run(d, 20)))).toBe('night');
  });

  it('토·일에만 달리면 주말 집중형', () => {
    // 12-14가 월요일이라 1일 전 = 일요일, 2일 전 = 토요일
    expect(judge([1, 2, 8, 9, 15].map((d) => run(d, 14)))).toBe('weekend');
  });

  it('평균 거리가 길면 장거리 탐험형', () => {
    expect(judge([3, 4, 10, 11, 17].map((d) => run(d, 14, 16)))).toBe('long');
  });

  it('평균 페이스가 빠르면 스피드형', () => {
    expect(judge([3, 4, 10, 11, 17].map((d) => run(d, 14, 5, 240)))).toBe('speed');
  });

  it('러닝 횟수만큼 모임에 나가면 친목 소셜형', () => {
    expect(judge([3, 4, 10, 11, 17].map((d) => run(d, 14)), { meetingsThisMonth: 5, meetingsTotal: 9 })).toBe('social');
  });

  it('뚜렷한 특징 없이 모임 참여가 없으면 나홀로 자유형', () => {
    expect(judge([3, 4, 10, 11, 17].map((d) => run(d, 14)), { meetingsThisMonth: 0, meetingsTotal: 0 })).toBe('solo');
  });

  it('결과는 항상 8종 중 하나', () => {
    expect(Object.keys(RUNNING_TYPES)).toContain(judge([3, 4, 10, 11, 17].map((d) => run(d, 14))));
  });
});
