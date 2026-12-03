import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  Alert,
  TouchableOpacity,
  Animated,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import EmptyStateIcon from '../components/EmptyStateIcon';
import { useAuth } from '../contexts/AuthContext';
import { useEvents } from '../contexts/EventContext';
import { useCommunity } from '../contexts/CommunityContext';
import { useTheme } from '../contexts/ThemeContext';
import { useTabBarSpace } from '../constants/layout';
import {
  formatListTime,
  formatPostTime,
  isActiveChatRoom,
  sortChatRoomsByRecent,
  getChatParticipantCount,
  isMyChatRoom,
  POST_FILTER_ALL,
  POST_FILTER_MINE,
  POST_FILTER_CHIPS,
  getPostCategoryLabel,
  isMyPost,
  filterPosts,
  getPostThumbnail,
} from '../utils/communityList';

const TAB_CHAT = '채팅';
const TAB_BOARD = '게시판';

// 화면 이동 파라미터에 Date 객체를 넣지 않도록 문자열로 바꾼다
const toSerializable = (value) =>
  value && typeof value.toISOString === 'function' ? value.toISOString() : value;

/**
 * 커뮤니티탭: 채팅 목록 + 게시판 목록 (확정안: design/community-tab-redesign/README.md)
 * 모임 목록은 지도탭과 홈에서 본다.
 */
const CommunityScreen = ({ navigation, route }) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  // 떠 있는 탭바에 마지막 콘텐츠가 가리지 않도록 띄울 높이
  const tabBarSpace = useTabBarSpace();
  const { user } = useAuth();
  const { allEvents, chatRooms } = useEvents();
  const {
    posts,
    hasBoardNotification,
    notifications,
    handleChatTabClick,
    handleChatRoomClick,
    handleBoardTabClick,
  } = useCommunity();

  const [activeTab, setActiveTab] = useState(TAB_CHAT);
  const [postFilter, setPostFilter] = useState(POST_FILTER_ALL);

  // 탭 전환 애니메이션 (0: 채팅, 1: 게시판) — 모임탭 토글과 같은 움직임
  const slideAnim = useRef(new Animated.Value(0)).current;
  const [toggleTrackWidth, setToggleTrackWidth] = useState(0);

  const selectTab = (tab) => {
    setActiveTab(tab);
    if (tab === TAB_CHAT) {
      handleChatTabClick();
    } else {
      // 게시판 탭에 들어오면 새 소식 점을 지운다
      handleBoardTabClick();
    }
  };

  // 다른 화면에서 넘긴 activeTab 으로 탭을 연다. 같은 값으로 다시 들어와도 동작하도록 바로 비운다
  const activeTabFromRoute = route?.params?.activeTab;
  useEffect(() => {
    if (!activeTabFromRoute) return;
    if (activeTabFromRoute === TAB_CHAT || activeTabFromRoute === TAB_BOARD) {
      selectTab(activeTabFromRoute);
    }
    navigation.setParams({ activeTab: undefined });
  }, [activeTabFromRoute]);

  useEffect(() => {
    Animated.spring(slideAnim, {
      toValue: activeTab === TAB_BOARD ? 1 : 0,
      useNativeDriver: true,
      friction: 9,
      tension: 80,
    }).start();
  }, [activeTab, slideAnim]);

  // ── 채팅 ──────────────────────────────────────────────

  // 채팅방별 안 읽은 메시지 수 (message 알림 기준)
  const unreadByChatRoom = useMemo(() => {
    const counts = {};
    (notifications || []).forEach((notification) => {
      if (notification.type !== 'message' || notification.isRead || notification.chatId == null) return;
      const key = `${notification.chatId}`;
      counts[key] = (counts[key] || 0) + 1;
    });
    return counts;
  }, [notifications]);

  // 종료·삭제된 모임의 채팅방은 빼고 최근 대화 순으로
  const chatList = useMemo(
    () => sortChatRoomsByRecent((chatRooms || []).filter((room) => isActiveChatRoom(room, allEvents))),
    [chatRooms, allEvents]
  );

  const totalUnread = useMemo(
    () => chatList.reduce((sum, room) => sum + (unreadByChatRoom[`${room.id}`] || 0), 0),
    [chatList, unreadByChatRoom]
  );

  const handleChatRoomPress = (chatRoom) => {
    handleChatRoomClick(chatRoom.id); // 채팅방을 열면 그 방의 알림을 읽음 처리

    navigation.navigate('Chat', {
      chatRoom: {
        ...chatRoom,
        createdAt: toSerializable(chatRoom.createdAt),
        lastMessageTime: toSerializable(chatRoom.lastMessageTime),
        updatedAt: toSerializable(chatRoom.updatedAt),
      },
      returnToCommunity: true,
    });
  };

  // ── 게시판 ────────────────────────────────────────────

  const postList = useMemo(() => filterPosts(posts, postFilter, user), [posts, postFilter, user]);

  const handlePostPress = (post) => {
    try {
      // 안전한 데이터 전달을 위해 필요한 필드만 추출
      const safePost = {
        id: post.id || '',
        title: post.title || '',
        content: post.content || '',
        author: post.isAnonymous ? '익명' : post.author,
        authorId: post.authorId || '',
        createdAt: post.createdAt
          ? (post.createdAt instanceof Date ? post.createdAt.toISOString() : post.createdAt)
          : new Date().toISOString(),
        category: post.category || 'free',
        isAnonymous: post.isAnonymous || false,
        likes: Array.isArray(post.likes) ? post.likes : [],
        comments: Array.isArray(post.comments) ? post.comments : [],
        images: Array.isArray(post.images) ? post.images : [],
        hashtags: post.hashtags || [],
        location: post.location || '',
      };

      navigation.navigate('PostDetail', { post: safePost });
    } catch (error) {
      console.error('❌ 게시글 클릭 오류:', error);
      Alert.alert('오류', '게시글을 불러오는 중 오류가 발생했습니다.');
    }
  };

  const handleCreatePost = () => {
    navigation.navigate('PostCreate');
  };

  // ── 그리기 ────────────────────────────────────────────

  const renderChatRow = (chatRoom, index) => {
    const relatedEvent = (allEvents || []).find((event) => event.id === chatRoom.eventId);
    const unreadCount = unreadByChatRoom[`${chatRoom.id}`] || 0;
    const isLast = index === chatList.length - 1;

    return (
      <TouchableOpacity
        key={chatRoom.id}
        style={[styles.row, isLast && styles.rowLast]}
        onPress={() => handleChatRoomPress(chatRoom)}
        activeOpacity={0.8}
      >
        {relatedEvent?.imageUrl ? (
          <Image source={{ uri: relatedEvent.imageUrl }} style={styles.chatThumb} resizeMode="cover" />
        ) : (
          <View style={[styles.chatThumb, styles.thumbPlaceholder]}>
            <Ionicons name="chatbubbles-outline" size={22} color={colors.TEXT_SECONDARY} />
          </View>
        )}

        <View style={styles.rowBody}>
          <View style={styles.chatTitleLine}>
            <Text style={styles.chatTitle} numberOfLines={1}>{chatRoom.title}</Text>
            <Text style={styles.chatCount}>{getChatParticipantCount(chatRoom, relatedEvent)}</Text>
            {isMyChatRoom(chatRoom, user?.uid) && (
              <View style={styles.smallTag}>
                <Text style={styles.smallTagText}>내가 만든</Text>
              </View>
            )}
          </View>
          <Text style={[styles.chatLast, unreadCount > 0 && styles.chatLastUnread]} numberOfLines={1}>
            {chatRoom.lastMessage || '아직 대화가 없어요. 먼저 인사해 보세요'}
          </Text>
        </View>

        <View style={styles.chatMeta}>
          <Text style={styles.chatTime}>{formatListTime(chatRoom.lastMessageTime)}</Text>
          {unreadCount > 0 && (
            <View style={styles.unreadBadge}>
              <Text style={styles.unreadBadgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
            </View>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  const renderPostRow = (post, index) => {
    // 게시글 화면이 사진을 작성자 본인에게만 보여주므로 목록의 미리보기도 내 글에만 붙인다
    const thumbnail = isMyPost(post, user) ? getPostThumbnail(post) : null;
    const likeCount = Array.isArray(post.likes) ? post.likes.length : 0;
    const commentCount = Array.isArray(post.comments) ? post.comments.length : 0;
    const isLast = index === postList.length - 1;

    return (
      <TouchableOpacity
        key={post.id}
        style={[styles.row, styles.postRow, isLast && styles.rowLast]}
        onPress={() => handlePostPress(post)}
        activeOpacity={0.8}
      >
        <View style={styles.rowBody}>
          <View style={styles.postMetaLine}>
            <View style={styles.categoryTag}>
              <Text style={styles.categoryTagText}>{getPostCategoryLabel(post.category)}</Text>
            </View>
            <Text style={styles.postTime}>{formatPostTime(post.createdAt)}</Text>
            {isMyPost(post, user) && (
              <View style={styles.smallTag}>
                <Text style={styles.smallTagText}>내 글</Text>
              </View>
            )}
          </View>
          <Text style={styles.postTitle} numberOfLines={2}>{post.title}</Text>
          {!!post.content && (
            <Text style={styles.postContent} numberOfLines={2}>{post.content}</Text>
          )}
          <View style={styles.postFooter}>
            <Text style={styles.postFooterText} numberOfLines={1}>
              {post.isAnonymous ? '익명' : post.author}
            </Text>
            <View style={styles.postStat}>
              <Ionicons name="heart-outline" size={13} color={colors.TEXT_SECONDARY} />
              <Text style={styles.postFooterText}>{likeCount}</Text>
            </View>
            <View style={styles.postStat}>
              <Ionicons name="chatbubble-outline" size={13} color={colors.TEXT_SECONDARY} />
              <Text style={styles.postFooterText}>{commentCount}</Text>
            </View>
          </View>
        </View>
        {!!thumbnail && (
          <Image source={{ uri: thumbnail }} style={styles.postThumb} resizeMode="cover" />
        )}
      </TouchableOpacity>
    );
  };

  // art(EmptyStateIcon 이름)를 주면 선 그림 대신 컬러 아이콘을 그린다
  const renderEmpty = (icon, title, text, art) => (
    <View style={styles.empty}>
      {art ? (
        <View style={styles.emptyArt}>
          <EmptyStateIcon name={art} />
        </View>
      ) : (
        <View style={styles.emptyIcon}>
          <Ionicons name={icon} size={28} color={isDark ? colors.PRIMARY : colors.TEXT_SECONDARY_STRONG} />
        </View>
      )}
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );

  const pillWidth = toggleTrackWidth > 0 ? (toggleTrackWidth - 8) / 2 : 0;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        stickyHeaderIndices={[0]}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: tabBarSpace + (activeTab === TAB_BOARD ? 84 : 24) }}
      >
        {/* 탭 (위에 고정) */}
        <View style={styles.tabsWrap}>
          <View
            style={styles.tabs}
            onLayout={(e) => setToggleTrackWidth(e.nativeEvent.layout.width)}
          >
            {pillWidth > 0 && (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.tabPill,
                  {
                    width: pillWidth,
                    transform: [{
                      translateX: slideAnim.interpolate({ inputRange: [0, 1], outputRange: [0, pillWidth] }),
                    }],
                  },
                ]}
              />
            )}
            <TouchableOpacity
              style={styles.tab}
              activeOpacity={0.8}
              onPress={() => selectTab(TAB_CHAT)}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === TAB_CHAT }}
              accessibilityLabel={totalUnread > 0 ? `채팅, 안 읽은 메시지 ${totalUnread}개` : '채팅'}
            >
              <Text style={[styles.tabText, activeTab === TAB_CHAT && styles.tabTextOn]}>채팅</Text>
              {totalUnread > 0 && (
                <View style={styles.tabBadge}>
                  <Text style={styles.tabBadgeText}>{totalUnread > 99 ? '99+' : totalUnread}</Text>
                </View>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.tab}
              activeOpacity={0.8}
              onPress={() => selectTab(TAB_BOARD)}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === TAB_BOARD }}
              accessibilityLabel={hasBoardNotification ? '게시판, 새 소식 있음' : '게시판'}
            >
              <Text style={[styles.tabText, activeTab === TAB_BOARD && styles.tabTextOn]}>게시판</Text>
              {hasBoardNotification && <View style={styles.tabDot} />}
            </TouchableOpacity>
          </View>
        </View>

        {activeTab === TAB_CHAT ? (
          <View style={styles.list}>
            {chatList.length > 0
              ? chatList.map(renderChatRow)
              : renderEmpty(
                  'chatbubbles-outline',
                  '참여 중인 채팅방이 없어요',
                  '러닝 모임에 참여하면\n모임 채팅방이 자동으로 생겨요.',
                  'noChats'
                )}
          </View>
        ) : (
          <>
            {/* 분류 칩 */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
            >
              {POST_FILTER_CHIPS.map((chip) => {
                const selected = postFilter === chip.key;
                return (
                  <TouchableOpacity
                    key={chip.key}
                    style={[styles.chip, selected && styles.chipOn]}
                    onPress={() => setPostFilter(chip.key)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextOn]}>{chip.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={styles.list}>
              {postList.length > 0
                ? postList.map(renderPostRow)
                : postFilter === POST_FILTER_MINE
                  ? renderEmpty('create-outline', '아직 쓴 글이 없어요', '러닝 이야기를 첫 글로 남겨 보세요.')
                  : renderEmpty('document-text-outline', '아직 게시글이 없어요', '첫 번째 글을 남겨 보세요.')}
            </View>
          </>
        )}
      </ScrollView>

      {/* 떠 있는 글쓰기 버튼 */}
      {activeTab === TAB_BOARD && (
        <TouchableOpacity
          style={[styles.fab, { bottom: tabBarSpace + 12 }]}
          onPress={handleCreatePost}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="글쓰기"
        >
          <Ionicons name="add" size={20} color={colors.ON_PRIMARY} />
          <Text style={styles.fabText}>글쓰기</Text>
        </TouchableOpacity>
      )}
    </SafeAreaView>
  );
};

// 밝은 테마에서는 시안 글자가 잘 안 보여 시안은 선택된 탭·칩·버튼 바탕에만 쓰고 글자는 본문 색을 쓴다.
const createStyles = (colors, isDark) => {
  const cardBg = isDark ? colors.CARD : colors.SURFACE;
  const raisedBg = isDark ? colors.SURFACE : colors.BORDER;
  const tintBg = colors.PRIMARY + '29';

  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.BACKGROUND,
    },
    scrollView: {
      flex: 1,
    },

    // 탭
    tabsWrap: {
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 12,
      backgroundColor: colors.BACKGROUND,
    },
    // 모임탭의 '같이 달리기 / 러닝 피드' 전환(ScheduleScreen의 modeToggle*)과 같은 모양
    tabs: {
      flexDirection: 'row',
      padding: 4,
      borderRadius: 12,
      backgroundColor: colors.SURFACE,
    },
    tabPill: {
      position: 'absolute',
      top: 4,
      bottom: 4,
      left: 4,
      borderRadius: 10,
      backgroundColor: colors.PRIMARY,
    },
    tab: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      borderRadius: 10,
      paddingVertical: 10,
    },
    tabText: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.TEXT_SECONDARY,
    },
    tabTextOn: {
      color: '#000000',
    },
    tabBadge: {
      minWidth: 18,
      height: 18,
      paddingHorizontal: 5,
      borderRadius: 9,
      backgroundColor: colors.ERROR,
      alignItems: 'center',
      justifyContent: 'center',
    },
    tabBadgeText: {
      fontSize: 11,
      fontFamily: 'Pretendard-Bold',
      color: '#FFFFFF',
    },
    tabDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.ERROR,
      marginBottom: 8,
    },

    // 목록 공통
    list: {
      paddingHorizontal: 16,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.BORDER,
    },
    rowLast: {
      borderBottomWidth: 0,
    },
    rowBody: {
      flex: 1,
      minWidth: 0,
    },
    thumbPlaceholder: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    smallTag: {
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: 6,
      backgroundColor: raisedBg,
    },
    smallTagText: {
      fontSize: 10,
      fontFamily: 'Pretendard-Bold',
      color: colors.TEXT_SECONDARY_STRONG,
    },

    // 채팅 목록
    chatThumb: {
      width: 52,
      height: 52,
      borderRadius: 26,
      backgroundColor: colors.BANNER_PLACEHOLDER,
    },
    chatTitleLine: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    chatTitle: {
      flexShrink: 1,
      fontSize: 15,
      fontFamily: 'Pretendard-SemiBold',
      color: colors.TEXT,
    },
    chatCount: {
      fontSize: 12,
      fontFamily: 'Pretendard-Regular',
      color: colors.TEXT_SECONDARY,
    },
    chatLast: {
      marginTop: 3,
      fontSize: 13,
      fontFamily: 'Pretendard-Regular',
      color: colors.TEXT_SECONDARY,
    },
    chatLastUnread: {
      fontFamily: 'Pretendard-Medium',
      color: colors.TEXT_SECONDARY_STRONG,
    },
    chatMeta: {
      alignItems: 'flex-end',
      gap: 5,
    },
    chatTime: {
      fontSize: 11,
      fontFamily: 'Pretendard-Regular',
      color: colors.TEXT_SECONDARY,
    },
    unreadBadge: {
      minWidth: 20,
      height: 20,
      paddingHorizontal: 6,
      borderRadius: 10,
      backgroundColor: colors.ERROR,
      alignItems: 'center',
      justifyContent: 'center',
    },
    unreadBadgeText: {
      fontSize: 11,
      fontFamily: 'Pretendard-Bold',
      color: '#FFFFFF',
    },

    // 게시판 칩
    chips: {
      flexDirection: 'row',
      gap: 6,
      paddingHorizontal: 16,
      paddingBottom: 4,
    },
    chip: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.BORDER,
    },
    chipOn: {
      backgroundColor: colors.PRIMARY,
      borderColor: colors.PRIMARY,
    },
    chipText: {
      fontSize: 13,
      fontFamily: 'Pretendard-Medium',
      color: colors.TEXT_SECONDARY,
    },
    chipTextOn: {
      fontFamily: 'Pretendard-SemiBold',
      color: colors.ON_PRIMARY,
    },

    // 게시판 목록
    postRow: {
      paddingVertical: 14,
    },
    postMetaLine: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    categoryTag: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 6,
      backgroundColor: tintBg,
    },
    categoryTagText: {
      fontSize: 12,
      fontFamily: 'Pretendard-SemiBold',
      color: colors.TEXT_SECONDARY_STRONG,
    },
    postTime: {
      fontSize: 12,
      fontFamily: 'Pretendard-Regular',
      color: colors.TEXT_SECONDARY,
    },
    postTitle: {
      marginTop: 6,
      fontSize: 15,
      lineHeight: 21,
      fontFamily: 'Pretendard-SemiBold',
      color: colors.TEXT,
    },
    postContent: {
      marginTop: 3,
      fontSize: 13,
      lineHeight: 19,
      fontFamily: 'Pretendard-Regular',
      color: colors.TEXT_SECONDARY,
    },
    postFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: 8,
    },
    postFooterText: {
      flexShrink: 1,
      fontSize: 12,
      fontFamily: 'Pretendard-Regular',
      color: colors.TEXT_SECONDARY,
    },
    postStat: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
    },
    postThumb: {
      width: 72,
      height: 72,
      borderRadius: 12,
      backgroundColor: colors.BANNER_PLACEHOLDER,
    },

    // 빈 상태
    empty: {
      alignItems: 'center',
      paddingTop: 48,
      paddingHorizontal: 12,
    },
    emptyArt: {
      marginBottom: 12,
    },
    emptyIcon: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: tintBg,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 14,
    },
    emptyTitle: {
      fontSize: 16,
      fontFamily: 'Pretendard-SemiBold',
      color: colors.TEXT,
    },
    emptyText: {
      marginTop: 6,
      fontSize: 13,
      lineHeight: 20,
      fontFamily: 'Pretendard-Regular',
      color: colors.TEXT_SECONDARY,
      textAlign: 'center',
    },

    // 떠 있는 글쓰기 버튼
    fab: {
      position: 'absolute',
      right: 16,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingLeft: 14,
      paddingRight: 18,
      paddingVertical: 13,
      borderRadius: 24,
      backgroundColor: colors.PRIMARY,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.3,
      shadowRadius: 10,
      elevation: 6,
    },
    fabText: {
      fontSize: 14,
      fontFamily: 'Pretendard-Bold',
      color: colors.ON_PRIMARY,
    },
  });
};

export default CommunityScreen;
