import {
  parseBirthDate,
  calculateAge,
  canProceedOnboardingStep,
} from '../utils/onboardingSteps';

describe('onboardingSteps', () => {
  // 2026-11-29
  const today = new Date(2026, 10, 29, 12, 0);

  test('생년월일 해석', () => {
    expect(parseBirthDate('920101', today)).toEqual(new Date(1992, 0, 1));
    expect(parseBirthDate('050315', today)).toEqual(new Date(2005, 2, 15));
    expect(parseBirthDate('92010', today)).toBeNull();
    expect(parseBirthDate('921301', today)).toBeNull();
    // 없는 날짜
    expect(parseBirthDate('930230', today)).toBeNull();
    // 오늘보다 뒤인 날짜
    expect(parseBirthDate('261231', today)).toBeNull();
  });

  test('만 나이', () => {
    expect(calculateAge('920101', today)).toBe(34);
    // 생일이 아직 안 지남
    expect(calculateAge('921130', today)).toBe(33);
    expect(calculateAge('921129', today)).toBe(34);
    expect(calculateAge('abc', today)).toBeNull();
  });

  test('단계별 진행 가능 여부', () => {
    const form = {
      nickname: '한강러너',
      gender: 'female',
      birthDate: '920101',
      runningLevel: 'intermediate',
      preferredCourses: ['banpo'],
      preferredTimes: ['morning'],
      runningStyles: ['steady'],
      favoriteSeasons: ['autumn'],
      currentGoals: ['10k'],
    };

    [1, 2, 3, 4].forEach((step) => {
      expect(canProceedOnboardingStep(step, form, today)).toBe(true);
    });

    // 닉네임은 2자 이상
    expect(canProceedOnboardingStep(1, { ...form, nickname: ' 한 ' }, today)).toBe(false);
    expect(canProceedOnboardingStep(1, { ...form, gender: '' }, today)).toBe(false);
    expect(canProceedOnboardingStep(1, { ...form, birthDate: '9201' }, today)).toBe(false);
    expect(canProceedOnboardingStep(2, { ...form, runningLevel: '' }, today)).toBe(false);
    expect(canProceedOnboardingStep(3, { ...form, preferredCourses: [] }, today)).toBe(false);
    // 4단계는 네 항목 모두 하나 이상
    ['preferredTimes', 'runningStyles', 'favoriteSeasons', 'currentGoals'].forEach((key) => {
      expect(canProceedOnboardingStep(4, { ...form, [key]: [] }, today)).toBe(false);
    });
    expect(canProceedOnboardingStep(5, form, today)).toBe(false);
  });
});
