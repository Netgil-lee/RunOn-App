/**
 * 러닝 성향 8종과 판정 규칙
 *
 * 러닝 기록은 휴대폰에만 있어서 판정은 앱에서 하고, 결과 키만 프로필(users.runningType)에 저장한다.
 */

import { getWorkoutDistanceMeters, getWorkoutDurationSeconds } from './runningWorkouts';

export const RUNNING_TYPES = {
  dawn: { name: '새벽 낭만형', description: '해 뜨기 전에 하루를 먼저 여는 러너.\n조용한 길이 제일 좋아요.' },
  steady: { name: '아침 꾸준형', description: '아침마다 빠지지 않고 달리는 러너.\n꾸준함이 가장 큰 무기예요.' },
  night: { name: '퇴근후 야행형', description: '하루를 달리기로 마무리하는 러너.\n밤공기를 가르며 달려요.' },
  social: { name: '친목 소셜형', description: '함께 달릴 때 더 멀리 가는 러너.\n모임에서 자주 만나요.' },
  long: { name: '장거리 탐험형', description: '한 번 나서면 멀리까지 달리는 러너.\n새로운 길을 좋아해요.' },
  speed: { name: '스피드형', description: '빠른 페이스로 시원하게 달리는 러너.\n기록 단축이 즐거워요.' },
  solo: { name: '나홀로 자유형', description: '내 리듬대로 혼자 달리는 러너.\n달리는 시간이 곧 쉬는 시간이에요.' },
  weekend: { name: '주말 집중형', description: '주말에 몰아서 달리는 러너.\n토요일 아침을 기다려요.' },
};

export const getRunningType = (key) => RUNNING_TYPES[key] || null;

const DAY_MS = 24 * 60 * 60 * 1000;
const WINDOW_DAYS = 56; // 최근 8주
export const MIN_RUNS = 5; // 이보다 적으면 "아직 알아가는 중"

// 이 값을 넘으면 그 성향이 뚜렷하다고 본다. 점수 = 내 값 / 기준값, 가장 높은 성향 하나를 고른다
const THRESHOLD = {
  dawnShare: 0.4, // 새벽 4~7시에 시작한 비율
  steadyShare: 0.4, // 아침 7~10시 비율
  steadyWeeks: 6, // 8주 중 달린 주 수 (아침 꾸준형의 조건)
  nightShare: 0.5, // 저녁 6시 이후 비율
  weekendShare: 0.6, // 토·일 비율
  longKm: 8, // 평균 거리
  speedSecPerKm: 330, // 평균 페이스 5'30"
  socialRatio: 0.5, // 최근 30일 러닝 횟수 대비 이번 달 모임 참여
};

/**
 * @param {Array} workouts 병합된 러닝 기록 (startTime, 거리, 시간)
 * @param {{ meetingsThisMonth?: number, meetingsTotal?: number, now?: Date }} options
 * @returns {string|null} RUNNING_TYPES의 키. 기록이 부족하면 null
 */
export const judgeRunningType = (workouts, { meetingsThisMonth = 0, meetingsTotal = 0, now = new Date() } = {}) => {
  const nowMs = now.getTime();
  const runs = (workouts || [])
    .map((w) => ({
      start: new Date(w?.startTime),
      meters: getWorkoutDistanceMeters(w),
      seconds: getWorkoutDurationSeconds(w),
    }))
    .filter((r) => !Number.isNaN(r.start.getTime())
      && r.start.getTime() <= nowMs
      && nowMs - r.start.getTime() <= WINDOW_DAYS * DAY_MS);
  if (runs.length < MIN_RUNS) return null;

  const share = (test) => runs.filter(test).length / runs.length;
  const hour = (r) => r.start.getHours();
  const totalMeters = runs.reduce((sum, r) => sum + r.meters, 0);
  const totalSeconds = runs.reduce((sum, r) => sum + r.seconds, 0);
  const activeWeeks = new Set(runs.map((r) => Math.floor((nowMs - r.start.getTime()) / (7 * DAY_MS)))).size;
  const runsLast30 = runs.filter((r) => nowMs - r.start.getTime() <= 30 * DAY_MS).length;
  const secPerKm = totalMeters > 0 && totalSeconds > 0 ? totalSeconds / (totalMeters / 1000) : 0;

  const scores = {
    dawn: share((r) => hour(r) >= 4 && hour(r) < 7) / THRESHOLD.dawnShare,
    steady: activeWeeks >= THRESHOLD.steadyWeeks
      ? share((r) => hour(r) >= 7 && hour(r) < 10) / THRESHOLD.steadyShare : 0,
    night: share((r) => hour(r) >= 18) / THRESHOLD.nightShare,
    weekend: share((r) => r.start.getDay() === 0 || r.start.getDay() === 6) / THRESHOLD.weekendShare,
    long: (totalMeters / runs.length / 1000) / THRESHOLD.longKm,
    speed: secPerKm > 0 ? THRESHOLD.speedSecPerKm / secPerKm : 0,
    social: (meetingsThisMonth / Math.max(1, runsLast30)) / THRESHOLD.socialRatio,
    // 개별 러닝이 모임이었는지는 기록에 없어서, 모임에 한 번도 참여하지 않은 사람만 본다
    solo: meetingsTotal === 0 ? 1 : 0,
  };

  return Object.keys(scores).reduce((best, key) => (scores[key] > scores[best] ? key : best), 'solo');
};
