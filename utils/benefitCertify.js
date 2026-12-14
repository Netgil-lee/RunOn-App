/**
 * 러닝 혜택 인증 규칙 (가게 QR → 오늘 달린 기록으로 인증)
 */

import { getWorkoutDistanceMeters } from './runningWorkouts';

export const NEAR_SHOP_RADIUS_M = 100; // 가게에서 이 거리 안에 있어야 인증할 수 있다

const BENEFIT_URL = /^(?:com\.runon\.app|runon|exp\+runon):\/\/benefit\/(cafes|foods)\/([^/?#]+)/i;

/** 가게 QR의 링크 runon://benefit/{cafes|foods}/{가게 ID} 를 읽는다. 아니면 null */
export const parseBenefitUrl = (url) => {
  const match = `${url || ''}`.match(BENEFIT_URL);
  return match ? { placeType: match[1].toLowerCase(), placeId: decodeURIComponent(match[2]) } : null;
};

/** 같은 기록을 같은 가게에서 두 번 쓰지 못하게 하는 키 (시작 시각) */
export const getRecordKey = (record) => `${new Date(record?.startTime).getTime()}`;

const isSameDay = (a, b) => a.getFullYear() === b.getFullYear()
  && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/**
 * 이 기록으로 인증할 수 있는지.
 * @param {object} record 러닝 기록
 * @param {{ minKm: number|null, usedKeys: Set<string>, now?: Date }} options minKm은 혜택 문구에서 읽은 최소 거리
 * @returns {{ ok: boolean, reason: string }}
 */
export const getCertifyStatus = (record, { minKm = null, usedKeys = new Set(), now = new Date() } = {}) => {
  const start = new Date(record?.startTime);
  if (Number.isNaN(start.getTime()) || !isSameDay(start, now)) return { ok: false, reason: '오늘 달린 기록이 아니에요' };
  if (usedKeys.has(getRecordKey(record))) return { ok: false, reason: '이 가게에서 이미 사용했어요' };
  if (minKm != null && getWorkoutDistanceMeters(record) < minKm * 1000) return { ok: false, reason: `${minKm}km보다 짧아요` };
  return { ok: true, reason: '' };
};
