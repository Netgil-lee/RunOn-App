/**
 * 커뮤니티탭(채팅 목록·게시판 목록·채팅방)용 도우미
 * 시각 값은 Firestore Timestamp / Date / 숫자 / ISO 문자열 / '방금 전' 같은 문구가 섞여 들어온다.
 */

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** 여러 형태의 시각 값을 Date 로. 읽지 못하면 null */
export const toDate = (value) => {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value.toDate === 'function') {
    const converted = value.toDate();
    return converted instanceof Date && !Number.isNaN(converted.getTime()) ? converted : null;
  }
  if (typeof value === 'object' && typeof value.seconds === 'number') {
    return new Date(value.seconds * 1000);
  }
  if (typeof value === 'number') {
    const fromNumber = new Date(value);
    return Number.isNaN(fromNumber.getTime()) ? null : fromNumber;
  }
  if (typeof value === 'string') {
    // 숫자로 시작하는 ISO 형식만 날짜로 읽는다 ('방금 전' 같은 문구는 제외)
    if (!/^\d{4}-\d{2}-\d{2}/.test(value)) return null;
    const fromString = new Date(value);
    return Number.isNaN(fromString.getTime()) ? null : fromString;
  }
  return null;
};

const diffInCalendarDays = (target, now) => {
  const a = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((a - b) / (24 * 60 * 60 * 1000));
};

/** '오후 9:12' */
export const formatClock = (date) => {
  const hours = date.getHours();
  const period = hours >= 12 ? '오후' : '오전';
  return `${period} ${hours % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')}`;
};

const formatMonthDay = (date, now) =>
  date.getFullYear() === now.getFullYear()
    ? `${date.getMonth() + 1}월 ${date.getDate()}일`
    : `${date.getFullYear()}. ${date.getMonth() + 1}. ${date.getDate()}.`;

/**
 * 채팅 목록의 마지막 대화 시각: 오늘 → '오후 9:12', 어제 → '어제', 그 밖 → '11월 20일'.
 * 날짜로 읽지 못한 문자열('방금 전')은 그대로 돌려준다.
 */
export const formatListTime = (value, now = new Date()) => {
  const date = toDate(value);
  if (!date) return typeof value === 'string' ? value : '';
  const days = diffInCalendarDays(date, now);
  if (days === 0) return formatClock(date);
  if (days === -1) return '어제';
  return formatMonthDay(date, now);
};

/** 게시글·댓글 시각: '방금 전' / '5분 전' / '2시간 전' / '어제' / '11월 21일' */
export const formatPostTime = (value, now = new Date()) => {
  const date = toDate(value);
  if (!date) return typeof value === 'string' ? value : '';
  const minutes = Math.floor((now - date) / 60000);
  if (minutes < 1) return '방금 전';
  if (minutes < 60) return `${minutes}분 전`;
  const days = diffInCalendarDays(date, now);
  if (days === 0) return `${Math.floor(minutes / 60)}시간 전`;
  if (days === -1) return '어제';
  return formatMonthDay(date, now);
};

/** 채팅방 날짜 구분선: '11월 23일 월요일' */
export const formatDayDivider = (date) =>
  `${date.getMonth() + 1}월 ${date.getDate()}일 ${WEEKDAYS[date.getDay()]}요일`;

/** 두 시각이 같은 날인지 (하나라도 읽지 못하면 false) */
export const isSameDay = (a, b) => {
  const first = toDate(a);
  const second = toDate(b);
  if (!first || !second) return false;
  return diffInCalendarDays(first, second) === 0;
};

/**
 * 목록에 보여 줄 채팅방인지. 종료된 모임·삭제된 모임의 채팅방은 보여 주지 않는다.
 */
export const isActiveChatRoom = (chatRoom, events) => {
  if (!chatRoom) return false;
  if (chatRoom.status === 'ended') return false;
  if (chatRoom.title && chatRoom.title.includes('(종료됨)')) return false;
  const relatedEvent = (events || []).find((event) => event.id === chatRoom.eventId);
  if (!relatedEvent) return false;
  return relatedEvent.status !== 'ended';
};

/** 최근 대화 순. 시각을 읽지 못하는 문구('방금 전')는 가장 최근으로 본다 */
export const sortChatRoomsByRecent = (chatRooms) =>
  (chatRooms || [])
    .map((room, index) => {
      const date = toDate(room.lastMessageTime);
      const rank = date ? date.getTime() : (typeof room.lastMessageTime === 'string' && room.lastMessageTime ? Infinity : 0);
      return { room, index, rank };
    })
    .sort((a, b) => (b.rank === a.rank ? a.index - b.index : b.rank > a.rank ? 1 : -1))
    .map(({ room }) => room);

/** 채팅방 참여 인원 수 */
export const getChatParticipantCount = (chatRoom, relatedEvent) => {
  const source = relatedEvent?.participants ?? chatRoom?.participants;
  if (Array.isArray(source)) return source.length;
  if (typeof source === 'number' && source > 0) return source;
  return 1;
};

/** 내가 만든 모임의 채팅방인지 */
export const isMyChatRoom = (chatRoom, uid) =>
  !!chatRoom && (chatRoom.isCreatedByUser === true || (!!uid && (chatRoom.createdBy === uid || chatRoom.organizerId === uid)));

// ── 게시판 ─────────────────────────────────────────────

export const POST_CATEGORIES = [
  { id: 'free', label: '자유 토크' },
  { id: 'tips', label: '러닝 팁' },
  { id: 'review', label: '모임 후기' },
  { id: 'question', label: '질문 답변' },
  { id: 'course', label: '코스 추천' },
  { id: 'gear', label: '러닝 용품' },
];

export const POST_FILTER_ALL = 'all';
export const POST_FILTER_MINE = 'mine';

/** 게시판 칩: 전체 / 내 글 / 분류 6개 */
export const POST_FILTER_CHIPS = [
  { key: POST_FILTER_ALL, label: '전체' },
  { key: POST_FILTER_MINE, label: '내 글' },
  ...POST_CATEGORIES.map(({ id, label }) => ({ key: id, label })),
];

export const getPostCategoryLabel = (categoryId) =>
  POST_CATEGORIES.find((category) => category.id === categoryId)?.label || categoryId || '';

/** 내가 쓴 글인지. authorId 가 있으면 그것으로, 없는 옛 글은 작성자 이름으로 본다 */
export const isMyPost = (post, user) => {
  if (!post || !user) return false;
  if (post.authorId) return post.authorId === user.uid;
  return !!user.displayName && post.author === user.displayName;
};

export const filterPosts = (posts, filterKey, user) => {
  const list = Array.isArray(posts) ? posts : [];
  if (!filterKey || filterKey === POST_FILTER_ALL) return list;
  if (filterKey === POST_FILTER_MINE) return list.filter((post) => isMyPost(post, user));
  return list.filter((post) => post.category === filterKey);
};

/** 목록에 보여 줄 첫 사진 주소. 없으면 null */
export const getPostThumbnail = (post) => {
  const first = Array.isArray(post?.images) ? post.images[0] : null;
  if (typeof first === 'string') return first.startsWith('http') ? first : null;
  const uri = first?.url || first?.uri;
  return typeof uri === 'string' && uri.startsWith('http') ? uri : null;
};
