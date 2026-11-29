import {
  getMannerLevel,
  parseTagCounts,
  buildPreferenceRows,
  buildProfileMeta,
} from '../utils/profileView';

describe('profileView', () => {
  test('매너거리 단계와 다음 단계까지 남은 거리', () => {
    expect(getMannerLevel(0)).toEqual({
      id: 'beginner',
      label: '런린이',
      next: { id: 'jogger', label: '조깅러', remaining: 13 },
    });
    expect(getMannerLevel(15)).toEqual({
      id: 'jogger',
      label: '조깅러',
      next: { id: 'runner', label: '하프러너', remaining: 5 },
    });
    // 경계값은 윗 단계
    expect(getMannerLevel(20).label).toBe('하프러너');
    expect(getMannerLevel(27.9).next).toEqual({ id: 'marathoner', label: '마스터즈', remaining: 0.1 });
    expect(getMannerLevel(40)).toEqual({ id: 'legend', label: '엘리트', next: null });
    expect(getMannerLevel(undefined).label).toBe('런린이');
  });

  test('받은 태그 문자열 해석과 정렬', () => {
    expect(parseTagCounts(['[2 #분위기 메이커에요]', '[6 #같이 달리고 싶어요]', '열정 러너에요'])).toEqual([
      { label: '같이 달리고 싶어요', count: 6 },
      { label: '분위기 메이커에요', count: 2 },
      { label: '열정 러너에요', count: 1 },
    ]);
    expect(parseTagCounts()).toEqual([]);
  });

  test('러닝 취향 줄', () => {
    const { rows, sameCount } = buildPreferenceRows({
      level: 'intermediate',
      preferredCourses: ['banpo', 'yangjae'],
      preferredTimes: ['morning'],
      runningStyles: [],
      favoriteSeasons: ['autumn'],
      currentGoals: ['10k'],
    });

    expect(rows.map((row) => row.label)).toEqual(['페이스', '코스', '시간', '스타일', '계절', '목표']);
    expect(rows[0].items).toEqual([{ text: '5-7분 페이스', same: false }]);
    // 한강공원은 짧은 이름으로, 계절은 이모지 없이
    expect(rows[1].items.map((item) => item.text)).toEqual(['반포', '양재천']);
    expect(rows[3].items).toEqual([]);
    expect(rows[4].items[0].text).toBe('가을');
    expect(sameCount).toBe(0);
  });

  test('나와 같은 항목 표시', () => {
    const theirs = {
      runningLevel: 'intermediate',
      preferredCourses: ['yeouido', 'mangwon'],
      preferredTimes: ['evening', 'night'],
    };
    const mine = {
      level: 'intermediate',
      preferredCourses: ['banpo', 'yeouido'],
      preferredTimes: ['evening'],
    };
    const { rows, sameCount } = buildPreferenceRows(theirs, mine);

    expect(rows[0].items[0].same).toBe(true);
    expect(rows[1].items).toEqual([
      { text: '여의도', same: true },
      { text: '망원', same: false },
    ]);
    expect(sameCount).toBe(3);
    // 값이 없거나 배열이 아니어도 깨지지 않는다
    expect(buildPreferenceRows(null).rows.every((row) => row.items.length === 0)).toBe(true);
    expect(buildPreferenceRows({ level: '중급', preferredCourses: 'banpo' }).sameCount).toBe(0);
  });

  test('기본 정보 한 줄', () => {
    expect(buildProfileMeta({ gender: 'female', age: 34, joined: '2026.03.12' })).toBe(
      '여성 · 34세 · 2026.03.12 가입'
    );
    expect(buildProfileMeta({ gender: 'male', joined: '-' })).toBe('남성');
    expect(buildProfileMeta()).toBe('');
  });
});
