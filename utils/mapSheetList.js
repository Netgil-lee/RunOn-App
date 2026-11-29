/**
 * 지도 탭 바텀시트 목록용 계산 (좌표·거리·정렬·칩 필터·표시 문구)
 */

import { parseEventStart, formatEventWhen } from './eventDateTime';
import { getDistanceMeters } from './eventRegion';
import { getOpenStatus } from './openStatus';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const DAY_MS = 24 * 60 * 60 * 1000;

export const FILTER_ALL = 'all';

export const EVENT_FILTER_CHIPS = [
  { key: FILTER_ALL, label: '전체' },
  { key: 'today', label: '오늘' },
  { key: 'weekend', label: '이번 주말' },
  { key: 'short', label: '5km 이하' },
];

export const PLACE_FILTER_CHIPS = [
  { key: FILTER_ALL, label: '전체' },
  { key: 'open', label: '영업 중' },
  { key: 'new', label: '신규' },
  { key: 'benefit', label: '인증 혜택' },
];

/** 모임·카페·푸드 문서에서 좌표를 { latitude, longitude }로 꺼낸다. 없으면 null */
export const getItemCoords = (item) => {
  if (!item) return null;
  const candidates = [
    item.coordinates && [item.coordinates.latitude ?? item.coordinates._lat, item.coordinates.longitude ?? item.coordinates._long],
    item.customMarkerCoords && [item.customMarkerCoords.latitude ?? item.customMarkerCoords.lat, item.customMarkerCoords.longitude ?? item.customMarkerCoords.lng],
    [item.latitude, item.longitude],
  ];
  for (const pair of candidates) {
    if (!pair || pair[0] == null || pair[1] == null) continue;
    const latitude = Number(pair[0]);
    const longitude = Number(pair[1]);
    if (Number.isFinite(latitude) && Number.isFinite(longitude)) return { latitude, longitude };
  }
  return null;
};

/** '350m' / '2.1km'. 거리를 모르면 빈 문자열 */
export const formatDistanceLabel = (meters) => {
  if (meters == null || !Number.isFinite(meters)) return '';
  if (meters < 1000) return `${Math.max(10, Math.round(meters / 10) * 10)}m`;
  return `${(meters / 1000).toFixed(1)}km`;
};

/**
 * 목록을 [{ item, distanceM }]로 바꾼다.
 * 기준 위치(origin)가 있으면 가까운 순으로 정렬하고, 좌표 없는 항목은 뒤로 보낸다.
 * 기준 위치가 없으면 원래 순서 그대로, distanceM 은 null.
 */
export const withDistance = (items, origin) => {
  if (!origin) return items.map((item) => ({ item, distanceM: null }));
  return items
    .map((item, index) => {
      const coords = getItemCoords(item);
      return { item, index, distanceM: coords ? getDistanceMeters(origin, coords) : null };
    })
    .sort((a, b) => {
      const da = a.distanceM ?? Infinity;
      const db = b.distanceM ?? Infinity;
      return da === db ? a.index - b.index : da - db;
    })
    .map(({ item, distanceM }) => ({ item, distanceM }));
};

// 이번 주 토요일 0시 ~ 월요일 0시. 일요일에는 어제(토)부터 오늘까지
const getWeekendRange = (now) => {
  const day = now.getDay();
  const offsetToSaturday = day === 0 ? -1 : 6 - day;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetToSaturday);
  return [start.getTime(), start.getTime() + 2 * DAY_MS];
};

const isSameDay = (a, b) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** 모임이 칩 조건에 맞는지 */
export const matchesEventFilter = (event, filterKey, now = new Date()) => {
  if (filterKey === FILTER_ALL) return true;
  if (filterKey === 'short') {
    const km = parseFloat(String(event?.distance ?? ''));
    return Number.isFinite(km) && km <= 5;
  }
  const start = parseEventStart(event);
  if (!start) return false;
  if (filterKey === 'today') return isSameDay(start, now);
  if (filterKey === 'weekend') {
    const [from, to] = getWeekendRange(now);
    return start.getTime() >= from && start.getTime() < to;
  }
  return true;
};

const toMillis = (value) => {
  if (!value) return 0;
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (typeof value.toDate === 'function') return value.toDate().getTime();
  if (typeof value.seconds === 'number') return value.seconds * 1000;
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
};

/** 최근 한 달 안에 입점했는지 (홈 '신규 입점'과 같은 기준) */
export const isNewPlace = (place, now = new Date()) => {
  const created = toMillis(place?.createdAt);
  if (!created) return false;
  const oneMonthAgo = new Date(now);
  oneMonthAgo.setMonth(oneMonthAgo.getMonth() - 1);
  return created >= oneMonthAgo.getTime();
};

export const hasBenefit = (place) =>
  typeof place?.runningCertificationBenefit === 'string' && place.runningCertificationBenefit.trim().length > 0;

/** 카페·푸드가 칩 조건에 맞는지 */
export const matchesPlaceFilter = (place, filterKey, now = new Date()) => {
  if (filterKey === 'open') return !!getOpenStatus(place?.operatingHours, now)?.isOpen;
  if (filterKey === 'new') return isNewPlace(place, now);
  if (filterKey === 'benefit') return hasBenefit(place);
  return true;
};

/** 목록에 쓸 대표 사진 주소. 없으면 null */
export const getPlaceImage = (place) => {
  const candidates = [place?.representativeImage, place?.defaultImage, place?.images?.[0]];
  return candidates.find((uri) => typeof uri === 'string' && uri.startsWith('http')) || null;
};

export const hasEventPhoto = (event) =>
  typeof event?.imageUrl === 'string' && event.imageUrl.startsWith('http');

/** 현재 참여 인원 (참여자 배열이 없는 예전 문서는 숫자 그대로, 최소 1명) */
export const getParticipantCount = (event) =>
  (Array.isArray(event?.participants) ? event.participants.length : event?.participants || 1);

/** 모임의 달리는 거리 표시 ('5km'). 없으면 '-' */
export const formatRunDistance = (event) => {
  if (event?.distance == null || event.distance === '') return '-';
  const text = String(event.distance).trim();
  return /km$/i.test(text) ? text : `${text}km`;
};

/**
 * 카드에 쓸 모임 일시.
 * 일주일 안이면 '오늘 06:30' / '토 07:00', 그 뒤는 '12월 5일 (토) 07:00'.
 * 날짜·시간을 읽지 못하면 문서에 적힌 글자를 그대로 쓴다.
 */
export const formatEventCardWhen = (event, now = new Date()) => {
  const start = parseEventStart(event);
  if (!start) {
    const date = typeof event?.date === 'string' ? event.date.replace(/^\d{4}년\s*/, '') : '';
    return [date || '날짜 미정', event?.time || ''].filter(Boolean).join(' ');
  }
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime();
  const days = Math.round((startDay - today) / DAY_MS);
  if (days >= 0 && days < 7) return formatEventWhen(start, now);
  const hh = String(start.getHours()).padStart(2, '0');
  const mm = String(start.getMinutes()).padStart(2, '0');
  return `${start.getMonth() + 1}월 ${start.getDate()}일 (${WEEKDAYS[start.getDay()]}) ${hh}:${mm}`;
};
