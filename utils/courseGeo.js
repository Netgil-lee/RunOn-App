/**
 * 코스 후기 · 이 코스로 달리기용 좌표 계산
 */

import { getDistanceMeters } from './eventRegion';

export const NEAR_PLACE_RADIUS_M = 500; // 가게에서 이 거리 안을 지난 기록만 후기로 올릴 수 있다
export const OFF_COURSE_M = 100; // 코스에서 이만큼 벗어나면 알린다
const MAX_ROUTE_POINTS = 500; // Firestore 문서 1MB 제한 — 긴 기록도 문서 하나에 들어가게

export const toCoords = (coordinates = []) => (
  (coordinates || [])
    .map((c) => ({ latitude: Number(c?.latitude ?? c?.lat), longitude: Number(c?.longitude ?? c?.lng) }))
    .filter((c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude))
);

/** 경로가 지점에서 radius 안을 한 번이라도 지났는지 */
export const passesNear = (coordinates, point, radius = NEAR_PLACE_RADIUS_M) => (
  !!point && toCoords(coordinates).some((c) => getDistanceMeters(c, point) <= radius)
);

/** 좌표 수를 max 이하로 고르게 줄인다 (처음과 끝은 유지) */
export const simplifyRoute = (coordinates, max = MAX_ROUTE_POINTS) => {
  const coords = toCoords(coordinates);
  if (coords.length <= max) return coords;
  const step = (coords.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => coords[Math.round(i * step)]);
};

// 짧은 구간이라 평면으로 근사한다: 점 p를 선분 a-b 위로 내린 지점
const projectOnSegment = (p, a, b) => {
  const kx = Math.cos((a.latitude * Math.PI) / 180);
  const dx = (b.longitude - a.longitude) * kx;
  const dy = b.latitude - a.latitude;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1,
    (((p.longitude - a.longitude) * kx) * dx + (p.latitude - a.latitude) * dy) / len2));
  return {
    latitude: a.latitude + (b.latitude - a.latitude) * t,
    longitude: a.longitude + (b.longitude - a.longitude) * t,
  };
};

/**
 * 현재 위치가 코스에서 얼마나 떨어져 있는지, 코스가 얼마나 남았는지.
 * @returns {{ offMeters: number, remainingMeters: number } | null} 코스 좌표가 2개 미만이면 null
 */
export const getCourseProgress = (point, coordinates) => {
  const coords = toCoords(coordinates);
  if (!point || coords.length < 2) return null;

  let best = { offMeters: Infinity, index: 0, foot: coords[0] };
  for (let i = 0; i < coords.length - 1; i += 1) {
    const foot = projectOnSegment(point, coords[i], coords[i + 1]);
    const offMeters = getDistanceMeters(point, foot);
    if (offMeters < best.offMeters) best = { offMeters, index: i, foot };
  }

  let remainingMeters = getDistanceMeters(best.foot, coords[best.index + 1]);
  for (let i = best.index + 1; i < coords.length - 1; i += 1) {
    remainingMeters += getDistanceMeters(coords[i], coords[i + 1]);
  }
  return { offMeters: best.offMeters, remainingMeters };
};

/**
 * 혜택 문구에서 최소 거리(km)를 읽는다. "3km 이상 달리면…" → 3. 거리가 없으면 null.
 * shortcut: 문구의 첫 "숫자+km"만 본다. 문구가 복잡해지면 가게 문서에 숫자 필드를 따로 둘 것
 */
export const parseBenefitMinKm = (text) => {
  const match = `${text || ''}`.match(/(\d+(?:\.\d+)?)\s*(?:km|킬로|키로)/i);
  return match ? Number(match[1]) : null;
};
