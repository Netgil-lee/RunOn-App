import {
  toDate,
  formatListTime,
  formatPostTime,
  formatDayDivider,
  isSameDay,
  isActiveChatRoom,
  sortChatRoomsByRecent,
  getChatParticipantCount,
  isMyChatRoom,
  getPostCategoryLabel,
  isMyPost,
  filterPosts,
  getPostThumbnail,
} from '../utils/communityList';

describe('communityList', () => {
  // 2026-11-24 (화) 21:30
  const now = new Date(2026, 10, 24, 21, 30);

  test('시각 값 읽기', () => {
    expect(toDate({ seconds: 1000 }).getTime()).toBe(1000000);
    expect(toDate({ toDate: () => new Date(5) }).getTime()).toBe(5);
    expect(toDate('2026-11-24T10:00:00.000Z')).toBeInstanceOf(Date);
    expect(toDate('방금 전')).toBeNull();
    expect(toDate(null)).toBeNull();
  });

  test('채팅 목록 시각', () => {
    expect(formatListTime(new Date(2026, 10, 24, 21, 12), now)).toBe('오후 9:12');
    expect(formatListTime(new Date(2026, 10, 24, 0, 5), now)).toBe('오전 12:05');
    expect(formatListTime(new Date(2026, 10, 23, 23, 0), now)).toBe('어제');
    expect(formatListTime(new Date(2026, 10, 20, 9, 0), now)).toBe('11월 20일');
    expect(formatListTime(new Date(2025, 11, 31, 9, 0), now)).toBe('2025. 12. 31.');
    expect(formatListTime('방금 전', now)).toBe('방금 전');
    expect(formatListTime(undefined, now)).toBe('');
  });

  test('게시글 시각', () => {
    expect(formatPostTime(new Date(2026, 10, 24, 21, 29, 40), now)).toBe('방금 전');
    expect(formatPostTime(new Date(2026, 10, 24, 21, 5), now)).toBe('25분 전');
    expect(formatPostTime(new Date(2026, 10, 24, 19, 0), now)).toBe('2시간 전');
    expect(formatPostTime(new Date(2026, 10, 23, 22, 0), now)).toBe('어제');
    expect(formatPostTime(new Date(2026, 10, 21, 8, 0), now)).toBe('11월 21일');
  });

  test('날짜 구분선', () => {
    expect(formatDayDivider(new Date(2026, 10, 23, 8, 0))).toBe('11월 23일 월요일');
    expect(isSameDay(new Date(2026, 10, 23, 1, 0), new Date(2026, 10, 23, 23, 0))).toBe(true);
    expect(isSameDay(new Date(2026, 10, 23, 23, 59), new Date(2026, 10, 24, 0, 1))).toBe(false);
    expect(isSameDay(null, new Date())).toBe(false);
  });

  test('종료·삭제된 모임의 채팅방은 목록에서 뺀다', () => {
    const events = [{ id: 'e1', status: 'active' }, { id: 'e2', status: 'ended' }];
    expect(isActiveChatRoom({ id: 'c1', eventId: 'e1', title: '한강 러닝' }, events)).toBe(true);
    expect(isActiveChatRoom({ id: 'c2', eventId: 'e2', title: '끝난 모임' }, events)).toBe(false);
    expect(isActiveChatRoom({ id: 'c3', eventId: 'e1', status: 'ended' }, events)).toBe(false);
    expect(isActiveChatRoom({ id: 'c4', eventId: 'e1', title: '모임 (종료됨)' }, events)).toBe(false);
    expect(isActiveChatRoom({ id: 'c5', eventId: 'gone' }, events)).toBe(false);
  });

  test('최근 대화 순 정렬', () => {
    const rooms = [
      { id: 'old', lastMessageTime: new Date(2026, 10, 20) },
      { id: 'none' },
      { id: 'justNow', lastMessageTime: '방금 전' },
      { id: 'new', lastMessageTime: new Date(2026, 10, 24) },
    ];
    expect(sortChatRoomsByRecent(rooms).map((r) => r.id)).toEqual(['justNow', 'new', 'old', 'none']);
    expect(sortChatRoomsByRecent(null)).toEqual([]);
  });

  test('참여 인원, 내가 만든 방', () => {
    expect(getChatParticipantCount({ participants: ['a'] }, { participants: ['a', 'b', 'c'] })).toBe(3);
    expect(getChatParticipantCount({ participants: ['a', 'b'] })).toBe(2);
    expect(getChatParticipantCount({})).toBe(1);
    expect(isMyChatRoom({ organizerId: 'me' }, 'me')).toBe(true);
    expect(isMyChatRoom({ organizerId: 'other' }, 'me')).toBe(false);
    expect(isMyChatRoom({ isCreatedByUser: true }, undefined)).toBe(true);
  });

  test('게시글 분류·내 글·썸네일', () => {
    const user = { uid: 'me', displayName: '러너' };
    const posts = [
      { id: '1', category: 'free', authorId: 'me' },
      { id: '2', category: 'tips', authorId: 'other', author: '러너' },
      { id: '3', category: 'question', author: '러너' },
    ];
    expect(getPostCategoryLabel('question')).toBe('질문 답변');
    expect(getPostCategoryLabel('etc')).toBe('etc');
    expect(isMyPost(posts[1], user)).toBe(false); // authorId 가 다르면 이름이 같아도 내 글이 아니다
    expect(filterPosts(posts, 'all', user).length).toBe(3);
    expect(filterPosts(posts, 'mine', user).map((p) => p.id)).toEqual(['1', '3']);
    expect(filterPosts(posts, 'free', user).map((p) => p.id)).toEqual(['1']);
    expect(filterPosts(null, 'all', user)).toEqual([]);

    expect(getPostThumbnail({ images: ['https://a/b.jpg'] })).toBe('https://a/b.jpg');
    expect(getPostThumbnail({ images: ['file:///local.jpg'] })).toBeNull();
    expect(getPostThumbnail({ images: [] })).toBeNull();
  });
});
