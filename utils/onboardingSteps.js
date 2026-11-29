// 온보딩(프로필 설정) 4단계의 진행 가능 판정과 생년월일(YYMMDD) 해석

export const ONBOARDING_STEP_COUNT = 4;

// YYMMDD → Date. 실제로 없는 날짜나 오늘보다 뒤인 날짜면 null
export const parseBirthDate = (birthDate, today = new Date()) => {
  if (!/^\d{6}$/.test(birthDate || '')) return null;

  const yy = parseInt(birthDate.slice(0, 2), 10);
  const month = parseInt(birthDate.slice(2, 4), 10);
  const day = parseInt(birthDate.slice(4, 6), 10);
  // 올해 뒤 두 자리 이하면 2000년대, 그보다 크면 1900년대
  const year = yy <= today.getFullYear() % 100 ? 2000 + yy : 1900 + yy;

  const date = new Date(year, month - 1, day);
  const isRealDate =
    date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;

  return isRealDate && date <= today ? date : null;
};

// 만 나이. 생년월일이 올바르지 않으면 null
export const calculateAge = (birthDate, today = new Date()) => {
  const birth = parseBirthDate(birthDate, today);
  if (!birth) return null;

  const hadBirthdayThisYear =
    today.getMonth() > birth.getMonth() ||
    (today.getMonth() === birth.getMonth() && today.getDate() >= birth.getDate());

  return today.getFullYear() - birth.getFullYear() - (hadBirthdayThisYear ? 0 : 1);
};

export const canProceedOnboardingStep = (step, form, today = new Date()) => {
  switch (step) {
    case 1:
      return (
        form.nickname.trim().length >= 2 &&
        form.gender !== '' &&
        parseBirthDate(form.birthDate, today) !== null
      );
    case 2:
      return form.runningLevel !== '';
    case 3:
      return form.preferredCourses.length > 0;
    case 4:
      return (
        form.preferredTimes.length > 0 &&
        form.runningStyles.length > 0 &&
        form.favoriteSeasons.length > 0 &&
        form.currentGoals.length > 0
      );
    default:
      return false;
  }
};
