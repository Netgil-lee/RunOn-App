// 러닝 측정·결과 화면의 숫자 표시 (RunningTrackerScreen, RunningResultScreen, RunSummary가 함께 쓴다)

/** 거리(m)를 큰 숫자와 단위로 나눈다. 1km 미만은 m, 그 이상은 소수 둘째 자리 km */
export const splitDistance = (meters) => {
  const safe = Math.max(0, Number(meters) || 0);
  return safe < 1000
    ? { value: String(Math.round(safe)), unit: 'm' }
    : { value: (safe / 1000).toFixed(2), unit: 'km' };
};

/** "6:11/km" → 6'11". 값이 없거나 0이면 "--" */
export const paceDisplay = (text) => {
  const match = /^(\d+):(\d{2})/.exec(text || '');
  if (!match || (match[1] === '0' && match[2] === '00')) return '--';
  return `${match[1]}'${match[2]}"`;
};

/** 초 → "31m 4s" (기록 저장·공유 카드에 쓰는 형식) */
export const formatDurationShort = (seconds) => {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${safe % 60}s`;
  return `${safe}s`;
};

/**
 * 이번 주 목표 진행. runMeters는 방금 달린 거리(막대에서 밝게 표시).
 * 주간 합계가 아직 방금 기록을 포함하지 못했으면 방금 거리만큼은 달린 것으로 본다.
 */
export const weekProgress = ({ weekMeters = 0, goalKm = 0, runMeters = 0 }) => {
  const totalKm = Math.max(Number(weekMeters) || 0, Number(runMeters) || 0) / 1000;
  const earlierKm = Math.max(0, totalKm - (Number(runMeters) || 0) / 1000);
  const ratio = (km) => (goalKm > 0 ? Math.min(1, km / goalKm) : 0);
  return {
    totalKm,
    ratio: ratio(totalKm),
    earlierRatio: ratio(earlierKm),
    remainingKm: Math.max(0, goalKm - totalKm),
  };
};
