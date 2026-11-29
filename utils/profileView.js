// 프로필·참여자 프로필 화면이 함께 쓰는 표시용 계산 (스펙: design/profile-redesign/README.md)
import {
  SEASON_OPTIONS,
  getCourseName,
  getGoalTitle,
  getLevelInfo,
  getStyleTitle,
  getTimeTitle,
} from '../constants/onboardingOptions';

export const MANNER_GOAL_KM = 42.195;

// 매너거리 단계 (낮은 단계부터)
export const MANNER_LEVELS = [
  { id: 'beginner', from: 0, label: '런린이' },
  { id: 'jogger', from: 13, label: '조깅러' },
  { id: 'runner', from: 20, label: '하프러너' },
  { id: 'marathoner', from: 28, label: '마스터즈' },
  { id: 'legend', from: 35, label: '엘리트' },
];

// 현재 단계와 다음 단계까지 남은 거리. 마지막 단계면 next는 null
export const getMannerLevel = (distance) => {
  const km = Number(distance) || 0;
  const index = MANNER_LEVELS.reduce((found, level, i) => (km >= level.from ? i : found), 0);
  const next = MANNER_LEVELS[index + 1] || null;

  return {
    id: MANNER_LEVELS[index].id,
    label: MANNER_LEVELS[index].label,
    next: next && {
      id: next.id,
      label: next.label,
      remaining: Math.round((next.from - km) * 10) / 10,
    },
  };
};

// "[3 #같이 달리고 싶어요]" 모양의 문자열 목록 → 많이 받은 순서의 { label, count }
export const parseTagCounts = (formattedTags = []) =>
  formattedTags
    .map((tag) => {
      const match = String(tag).match(/^\[(\d+)\s*#\s*(.+)\]$/);
      return match
        ? { label: match[2], count: parseInt(match[1], 10) }
        : { label: String(tag), count: 1 };
    })
    .sort((a, b) => b.count - a.count);

const SEASON_TITLES = Object.fromEntries(SEASON_OPTIONS.map((s) => [s.id, s.title]));
const LEVEL_IDS = ['beginner', 'intermediate', 'advanced'];

// 저장 위치에 따라 level / runningLevel 두 이름이 섞여 있다
const levelOf = (runningProfile) => runningProfile?.level || runningProfile?.runningLevel || '';
const listOf = (runningProfile, key) =>
  Array.isArray(runningProfile?.[key]) ? runningProfile[key] : [];

// 러닝 취향 카드의 줄. mine(내 러닝 취향)을 주면 같은 항목에 same: true, 같은 항목 수는 sameCount
export const buildPreferenceRows = (runningProfile, mine = null) => {
  const level = levelOf(runningProfile);

  const rows = [
    {
      label: '페이스',
      items: LEVEL_IDS.includes(level)
        ? [{ text: getLevelInfo(level).subtitle, same: !!mine && levelOf(mine) === level }]
        : [],
    },
    ...[
      ['코스', 'preferredCourses', (id) => getCourseName(id).replace('한강공원', '')],
      ['시간', 'preferredTimes', getTimeTitle],
      ['스타일', 'runningStyles', getStyleTitle],
      ['계절', 'favoriteSeasons', (id) => SEASON_TITLES[id] || id],
      ['목표', 'currentGoals', getGoalTitle],
    ].map(([label, key, toText]) => ({
      label,
      items: listOf(runningProfile, key).map((id) => ({
        text: toText(id),
        same: !!mine && listOf(mine, key).includes(id),
      })),
    })),
  ];

  return {
    rows,
    sameCount: rows.reduce((sum, row) => sum + row.items.filter((item) => item.same).length, 0),
  };
};

// "여성 · 34세 · 2026.03.12 가입" — 없는 값은 건너뛴다
export const buildProfileMeta = ({ gender, age, joined } = {}) =>
  [
    gender === 'male' ? '남성' : gender === 'female' ? '여성' : gender,
    age ? `${age}세` : null,
    joined && joined !== '-' ? `${joined} 가입` : null,
  ]
    .filter(Boolean)
    .join(' · ');
