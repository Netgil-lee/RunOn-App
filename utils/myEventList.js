/**
 * 모임탭 "내 모임" 목록용 도우미 (정렬, 날짜 문구)
 * 날짜·시간 읽기는 utils/eventDateTime 의 규칙을 그대로 쓴다.
 */
import { parseEventStart } from './eventDateTime';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

const pad2 = (value) => String(value).padStart(2, '0');

const diffInCalendarDays = (target, now) => {
  const a = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((a - b) / (24 * 60 * 60 * 1000));
};

/** '11월 21일 (토)' */
export const formatMyEventDate = (start) =>
  `${start.getMonth() + 1}월 ${start.getDate()}일 (${WEEKDAYS[start.getDay()]})`;

/**
 * 예정 모임의 시각 문구.
 * 오늘 → '오늘 20:00', 내일 → '내일 06:30', 6일 안 → '토 19:30', 그 밖(지난 날짜 포함) → '11월 28일 (토) 07:00'
 */
export const formatMyEventWhen = (start, now = new Date()) => {
  const time = `${pad2(start.getHours())}:${pad2(start.getMinutes())}`;
  const days = diffInCalendarDays(start, now);
  if (days === 0) return `오늘 ${time}`;
  if (days === 1) return `내일 ${time}`;
  if (days > 1 && days < 7) return `${WEEKDAYS[start.getDay()]} ${time}`;
  return `${formatMyEventDate(start)} ${time}`;
};

const sortByStart = (events, direction) =>
  (events || [])
    .map((event, index) => ({ event, index, start: parseEventStart(event) }))
    .sort((a, b) => {
      // 날짜를 읽지 못한 모임은 원래 순서대로 맨 뒤에 둔다
      if (!a.start && !b.start) return a.index - b.index;
      if (!a.start) return 1;
      if (!b.start) return -1;
      return direction * (a.start - b.start) || a.index - b.index;
    })
    .map(({ event }) => event);

/** 시작이 빠른 순 (예정 모임) */
export const sortEventsByStartAsc = (events) => sortByStart(events, 1);

/** 최근에 끝난 순 (종료된 모임) */
export const sortEventsByStartDesc = (events) => sortByStart(events, -1);

/** 참여 인원 수. participants 가 배열이 아니면 숫자로 본다 */
export const getEventParticipantCount = (event) =>
  Array.isArray(event?.participants) ? event.participants.length : Number(event?.participants) || 0;
