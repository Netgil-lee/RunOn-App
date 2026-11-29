/**
 * 러닝카페·푸드 영업 상태 계산
 *
 * 가게 문서의 operatingHours 는 요일 키(monday ~ sunday, 예전 문서는 '월요일' 같은 한글 키)에
 * 아래 중 하나가 들어 있다.
 *   - { open: '09:00', close: '21:00' } / { closed: true }
 *   - '09:00 - 21:00' 같은 문자열, 또는 '휴무'
 * 시간을 읽지 못하는 값은 추측하지 않고 "모름"(null)으로 돌려준다.
 */

const DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const KOREAN_DAY_KEYS = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
const DAY_MINUTES = 24 * 60;

const isClosedWord = (text) => {
  const word = String(text).trim().toLowerCase();
  return word === '휴무' || word === 'closed' || word === 'close';
};

// 문자열 안의 시각을 분 단위로 모두 뽑는다 ('오후 9:00' → 1260)
const extractClockMinutes = (text) => {
  const result = [];
  const pattern = /(오전|오후)?\s*(\d{1,2}):(\d{2})/g;
  let match = pattern.exec(text);
  while (match) {
    let hours = Number(match[2]);
    const minutes = Number(match[3]);
    if (match[1] === '오후' && hours !== 12) hours += 12;
    if (match[1] === '오전' && hours === 12) hours = 0;
    if (hours <= 24 && minutes < 60) result.push(hours * 60 + minutes);
    match = pattern.exec(text);
  }
  return result;
};

/**
 * 하루치 값을 읽는다.
 * { closed: true } = 휴무, { open, close } = 영업(분 단위), null = 알 수 없음
 */
const readDay = (operatingHours, dayIndex) => {
  const hours = operatingHours[DAY_KEYS[dayIndex]] ?? operatingHours[KOREAN_DAY_KEYS[dayIndex]];
  if (hours == null || hours === '') return { closed: true };

  if (typeof hours === 'string') {
    if (isClosedWord(hours)) return { closed: true };
    const [open, close] = extractClockMinutes(hours);
    return open != null && close != null ? { open, close } : null;
  }

  if (typeof hours === 'object') {
    if (hours.closed === true) return { closed: true };
    const openText = hours.open != null ? String(hours.open) : '';
    const closeText = hours.close != null ? String(hours.close) : '';
    if (!openText.trim() && !closeText.trim()) return { closed: true };
    if (isClosedWord(openText) || isClosedWord(closeText)) return { closed: true };
    const [open] = extractClockMinutes(openText);
    const [close] = extractClockMinutes(closeText);
    return open != null && close != null ? { open, close } : null;
  }

  return null;
};

const formatClock = (minutes) => {
  const wrapped = minutes % DAY_MINUTES;
  return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`;
};

// 마감이 오픈보다 이르거나 같으면 다음 날 새벽까지 영업하는 것으로 본다
const closesNextDay = (day) => day.close <= day.open;

/**
 * 지금 영업 중인지.
 * 반환: { isOpen, statusText, detail } 또는 null(운영시간을 알 수 없음)
 *   - statusText: '영업 중' | '영업 종료' | '오늘 휴무'
 *   - detail: '21:00 마감' | '10:00 오픈' | '내일 10:00 오픈' | ''
 */
export const getOpenStatus = (operatingHours, now = new Date()) => {
  if (!operatingHours || typeof operatingHours !== 'object') return null;

  const todayIndex = now.getDay();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  // 어제 영업이 자정을 넘겨 아직 이어지는 경우
  const yesterday = readDay(operatingHours, (todayIndex + 6) % 7);
  if (yesterday && !yesterday.closed && closesNextDay(yesterday) && nowMinutes < yesterday.close) {
    return { isOpen: true, statusText: '영업 중', detail: `${formatClock(yesterday.close)} 마감` };
  }

  const today = readDay(operatingHours, todayIndex);
  if (!today) return null;
  if (today.closed) return { isOpen: false, statusText: '오늘 휴무', detail: '' };

  if (nowMinutes < today.open) {
    return { isOpen: false, statusText: '영업 종료', detail: `${formatClock(today.open)} 오픈` };
  }

  const closeMinutes = closesNextDay(today) ? today.close + DAY_MINUTES : today.close;
  if (nowMinutes < closeMinutes) {
    return { isOpen: true, statusText: '영업 중', detail: `${formatClock(today.close)} 마감` };
  }

  const tomorrow = readDay(operatingHours, (todayIndex + 1) % 7);
  const detail = tomorrow && !tomorrow.closed ? `내일 ${formatClock(tomorrow.open)} 오픈` : '';
  return { isOpen: false, statusText: '영업 종료', detail };
};
