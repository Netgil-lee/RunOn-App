import React from 'react';
import { SvgXml } from 'react-native-svg';

/**
 * 매너거리 등급 메달 (벡터). 홈 바로가기 아이콘(components/home/ShortcutIcon.js)과 같은 그림 방식:
 * 위아래 그러데이션, 아래쪽 두께, 흰 하이라이트, 바닥 그림자. 다크·라이트 모드에서 같은 색을 쓴다.
 * 등급 id는 utils/profileView.js의 MANNER_LEVELS와 같다.
 */

const gradient = (id, from, to, mid) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${from}"/>${
    mid ? `<stop offset="0.45" stop-color="${mid}"/>` : ''
  }<stop offset="1" stop-color="${to}"/></linearGradient>`;

const NAVY_RIBBON = { ribbon: ['#55678F', '#1D2743'], ribbonDeep: ['#3A4870', '#131A30'], ribbonShine: 0.3 };

// 프라이머리 색은 가장 높은 등급(엘리트)에만 쓴다
const MEDALS = {
  beginner: {
    ...NAVY_RIBBON,
    coin: ['#B4F5CF', '#3DBE7B'],
    edge: '#23915A',
    inner: '#D8FBE6',
    innerStroke: '#3DBE7B',
    // 새싹
    emblem:
      '<path d="M48 71 L48 58" stroke="#1F8A54" stroke-width="3.5" stroke-linecap="round"/><path d="M48 62 Q38 62 37 52 Q47 52 48 62 Z" fill="#1F8A54"/><path d="M48 58 Q58 58 59 48 Q49 48 48 58 Z" fill="#2FA869"/>',
  },
  jogger: {
    ...NAVY_RIBBON,
    coin: ['#F6C399', '#C7783F'],
    edge: '#8E4F22',
    inner: '#FAD9BC',
    innerStroke: '#C7783F',
    // 러닝화
    emblem:
      '<path d="M35.5 65 Q35 58 40 56.5 L45.5 58.5 Q48.5 52.5 52.5 54 L58.5 60.5 Q61.5 61.5 61.5 65 Z" fill="#A85E2A"/><path d="M35.5 68 L61.5 68" stroke="#8E4F22" stroke-width="3" stroke-linecap="round"/><path d="M47.5 59.5 L50 62 M51 57.5 L53.5 60" stroke="#FAD9BC" stroke-width="1.8" stroke-linecap="round"/>',
  },
  runner: {
    ...NAVY_RIBBON,
    coin: ['#FFFFFF', '#BFCBD9'],
    edge: '#7C8B9E',
    inner: '#F4F7FA',
    innerStroke: '#AEBBCB',
    // 깃발
    emblem:
      '<path d="M42 49.5 L42 71" stroke="#6C7C91" stroke-width="3.5" stroke-linecap="round"/><path d="M43.5 50.5 L59 56 L43.5 61.5 Z" fill="#6C7C91" stroke="#6C7C91" stroke-width="2" stroke-linejoin="round"/>',
  },
  marathoner: {
    ...NAVY_RIBBON,
    coin: ['#FFDD63', '#F7B420'],
    edge: '#C98408',
    inner: '#FFE78A',
    innerStroke: '#F0A818',
    // 톱니 테두리
    behind:
      '<circle cx="48" cy="63" r="24.5" fill="none" stroke="#C98408" stroke-width="7" stroke-dasharray="5.5 7.3" stroke-linecap="round"/><circle cx="48" cy="60" r="24.5" fill="none" stroke="#F7B420" stroke-width="7" stroke-dasharray="5.5 7.3" stroke-linecap="round"/>',
    // 왕관
    emblem:
      '<path d="M38 67.5 L36 54 L43.5 60 L48 50.5 L52.5 60 L60 54 L58 67.5 Z" fill="#E08A06" stroke="#E08A06" stroke-width="2.5" stroke-linejoin="round"/><path d="M39 71 L57 71" stroke="#E08A06" stroke-width="3" stroke-linecap="round"/>',
  },
  legend: {
    ribbon: ['#B8FDFF', '#14C4D4', '#3AF8FF'],
    ribbonDeep: ['#3AF8FF', '#0FA9BB'],
    ribbonShine: 0.55,
    coin: ['#B8FDFF', '#14C4D4', '#3AF8FF'],
    edge: '#0A8EA3',
    inner: '#DDFEFF',
    innerStroke: '#3AF8FF',
    // 월계수
    behind: [
      [17, 50, -24],
      [15, 64, -2],
      [21, 77, 32],
      [79, 50, 24],
      [81, 64, 2],
      [75, 77, -32],
    ]
      .map(
        ([cx, cy, angle]) =>
          `<ellipse cx="${cx}" cy="${cy}" rx="4.5" ry="9" transform="rotate(${angle} ${cx} ${cy})" fill="url(#gRibbonDeep)"/>`
      )
      .join(''),
    // 별
    emblem:
      '<path d="M48 49 L50.8 56.3 L58.5 56.6 L52.4 61.5 L54.5 69 L48 64.7 L41.5 69 L43.6 61.5 L37.5 56.6 L45.2 56.3 Z" fill="#0A8EA3" stroke="#0A8EA3" stroke-width="2.5" stroke-linejoin="round"/>',
  },
};

const buildXml = (m) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs>${gradient('gRibbon', m.ribbon[0], m.ribbon[1], m.ribbon[2])}${gradient(
    'gRibbonDeep',
    m.ribbonDeep[0],
    m.ribbonDeep[1]
  )}${gradient('gCoin', m.coin[0], m.coin[1], m.coin[2])}</defs>` +
  '<ellipse cx="48" cy="89" rx="26" ry="4" fill="#000" opacity="0.16"/>' +
  '<path d="M56 6 L74 6 L58 44 L42 40 Z" fill="url(#gRibbonDeep)"/>' +
  '<path d="M22 6 L40 6 L54 40 L38 44 Z" fill="url(#gRibbon)"/>' +
  `<path d="M27 6 L33 6 L47 41 L42 42.5 Z" fill="#FFFFFF" opacity="${m.ribbonShine}"/>` +
  (m.behind || '') +
  `<rect x="42" y="34" width="12" height="9" rx="3" fill="${m.edge}"/>` +
  `<circle cx="48" cy="63" r="24" fill="${m.edge}"/>` +
  '<circle cx="48" cy="60" r="24" fill="url(#gCoin)"/>' +
  `<circle cx="48" cy="60" r="17" fill="${m.inner}" stroke="${m.innerStroke}" stroke-width="2.5"/>` +
  m.emblem +
  '<path d="M29 52 A21 21 0 0 1 42 40" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" fill="none" opacity="0.75"/>' +
  '</svg>';

const MEDAL_XML = Object.fromEntries(Object.entries(MEDALS).map(([id, medal]) => [id, buildXml(medal)]));

const MannerMedal = ({ level, size = 64 }) => {
  const xml = MEDAL_XML[level];
  if (!xml) return null;
  return <SvgXml xml={xml} width={size} height={size} />;
};

export default MannerMedal;
