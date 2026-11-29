import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  FlatList,
  Modal,
  StatusBar,
  Image,
  Animated,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useAuth } from '../contexts/AuthContext';
import { useEvents } from '../contexts/EventContext';
import { useCommunity } from '../contexts/CommunityContext';
import { useNotificationSettings } from '../contexts/NotificationSettingsContext';
import firestoreService from '../services/firestoreService';
import pushNotificationService from '../services/pushNotificationService';
import { useTheme } from '../contexts/ThemeContext';
import { parseEventStart } from '../utils/eventDateTime';
import { formatMyEventWhen } from '../utils/myEventList';
import { toDate, formatClock, formatDayDivider, isSameDay } from '../utils/communityList';

const ChatScreen = ({ route, navigation }) => {
  const { chatRoom: initialChatRoom, returnToCommunity } = route.params;
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { user } = useAuth();
  const { 
    addChatMessage, 
    handleChatRoomClick, 
    allEvents, 
    chatRooms,
    addConsecutiveInfoToMessages 
  } = useEvents();
  
  // 실시간 채팅방 데이터 사용
  const chatRoom = chatRooms.find(room => room.id === initialChatRoom.id) || initialChatRoom;
  
  // 모임 데이터에서 실제 참여자 수 가져오기
  const event = allEvents.find(e => e.id === chatRoom.eventId);
  const actualParticipantCount = event?.participants ? 
    (Array.isArray(event.participants) ? event.participants.length : event.participants) : 
    (Array.isArray(chatRoom.participants) ? chatRoom.participants.length : 1);
  const { createChatNotification } = useCommunity();
  const { isNotificationTypeEnabled } = useNotificationSettings();
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [showParticipantsModal, setShowParticipantsModal] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const flatListRef = useRef(null);
  
  // 모달 오버레이 페이드 애니메이션
  const participantsModalBackdropOpacity = useRef(new Animated.Value(0)).current;

  // 모달 애니메이션 효과
  useEffect(() => {
    if (showParticipantsModal) {
      Animated.timing(participantsModalBackdropOpacity, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }).start();
    } else {
      Animated.timing(participantsModalBackdropOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start();
    }
  }, [showParticipantsModal, participantsModalBackdropOpacity]);

  // 채팅방 진입 시 알림 해제 (한 번만 실행)
  useEffect(() => {
    handleChatRoomClick(chatRoom.id);
    console.log(`✅ ChatScreen 진입 - 채팅방 ${chatRoom.id} 알림 해제`);
  }, [chatRoom.id]); // chatRoom.id만 의존성으로 사용

  // 발신자 프로필 조회 결과(Promise)를 사람별로 기억한다. 화면을 나가면 사라진다
  const senderProfileCache = useRef(new Map());
  const getSenderProfile = (senderId) => {
    const cache = senderProfileCache.current;
    if (!cache.has(senderId)) {
      const request = firestoreService.getUserProfile(senderId);
      // 실패한 조회는 기억하지 않아 다음 메시지 갱신 때 다시 시도한다
      request.then((profile) => { if (!profile) cache.delete(senderId); }, () => cache.delete(senderId));
      cache.set(senderId, request);
    }
    return cache.get(senderId);
  };

  // Firestore에서 메시지 실시간 불러오기
  useEffect(() => {
    if (!chatRoom.id) {
      console.log('⚠️ 채팅방 ID가 없음');
      setLoadingMessages(false);
      return;
    }

    console.log('🔍 ChatScreen - 메시지 실시간 구독 시작:', chatRoom.id);
    
    const unsubscribe = firestoreService.onChatMessagesSnapshot(chatRoom.id, async (snapshot) => {
      const firestoreMessages = [];
      
      // 각 메시지에 발신자 프로필 정보 추가
      for (const doc of snapshot.docs) {
        const messageData = doc.data();
        
        // 발신자 프로필 정보 가져오기 - '나'인 경우 실제 닉네임으로 교체
        let senderProfileImage = null;
        let senderName = messageData.sender || '익명';
        
        try {
          if (messageData.senderId) {
            const userProfile = await getSenderProfile(messageData.senderId);
            if (userProfile) {
              senderProfileImage = userProfile.profileImage || null;
              
              // '나'인 경우 실제 닉네임으로 교체
              if (messageData.sender === '나') {
                senderName = userProfile.profile?.nickname || 
                            userProfile.profile?.displayName || 
                            userProfile.displayName || 
                            '사용자';
                console.log('🔍 ChatScreen - 기존 메시지 sender 교체:', {
                  original: messageData.sender,
                  new: senderName,
                  uid: messageData.senderId,
                  messageId: doc.id
                });
              } else {
                senderName = userProfile.profile?.nickname || 
                            userProfile.profile?.displayName || 
                            messageData.sender || 
                            '익명';
              }
            }
          }
        } catch (error) {
          console.warn('⚠️ 메시지 발신자 프로필 조회 실패:', messageData.senderId, error);
        }
        
        const processedMessage = {
          id: doc.id,
          text: messageData.text || '',
          sender: senderName,
          senderId: messageData.senderId || '',
          senderProfileImage: senderProfileImage,
          timestamp: messageData.timestamp?.toDate?.() || messageData.timestamp || new Date(),
          type: messageData.senderId === user?.uid ? 'sent' : 'received'
        };
        
        firestoreMessages.push(processedMessage);
      }
      
      // 시간순으로 정렬
      firestoreMessages.sort((a, b) => a.timestamp - b.timestamp);
      
      // 메시지 연속성 정보 추가
      const messagesWithConsecutiveInfo = addConsecutiveInfoToMessages(firestoreMessages);
      
      setMessages(messagesWithConsecutiveInfo);
      setLoadingMessages(false);
      console.log('✅ ChatScreen - 메시지 로드 완료:', {
        total: firestoreMessages.length,
        messages: firestoreMessages.map(msg => ({
          id: msg.id,
          sender: msg.sender,
          senderId: msg.senderId,
          hasProfileImage: !!msg.senderProfileImage
        }))
      });
    });

    return () => {
      console.log('🔍 ChatScreen - 메시지 실시간 구독 해제:', chatRoom.id);
      unsubscribe();
    };
  }, [chatRoom.id, user?.uid]);

  // 참여자 목록 가져오기
  const [participants, setParticipants] = useState([]);
  const [loadingParticipants, setLoadingParticipants] = useState(false);

  // 모임 데이터에서 참여자 정보 가져오기
  useEffect(() => {
    const fetchParticipants = async () => {
      if (!chatRoom.eventId) {
        console.log('⚠️ 채팅방에 eventId가 없음');
        return;
      }

      setLoadingParticipants(true);
      try {
        // EventContext에서 해당 모임 찾기
        const event = allEvents.find(e => e.id === chatRoom.eventId);
        if (!event) {
          console.log('⚠️ 해당 모임을 찾을 수 없음:', chatRoom.eventId);
          return;
        }

        console.log('🔍 모임 참여자 정보:', {
          eventId: event.id,
          participants: event.participants,
          organizerId: event.organizerId,
          participantsType: typeof event.participants,
          isArray: Array.isArray(event.participants)
        });

        // 참여자 배열이 없거나 비어있는 경우 처리
        if (!event.participants || (Array.isArray(event.participants) && event.participants.length === 0)) {
          console.log('⚠️ 모임에 참여자가 없음');
          setParticipants([]);
          return;
        }

        // 참여자 ID 배열 생성 (문자열이 아닌 배열인 경우 처리)
        const baseParticipantIds = Array.isArray(event.participants) ? event.participants : [event.participants];
        const participantIds = Array.from(new Set([...(baseParticipantIds || []), event.organizerId].filter(Boolean)));

        // 각 참여자의 프로필 정보 조회
        const participantProfiles = await Promise.all(
          participantIds.map(async (participantId) => {
            try {
              console.log('🔍 참여자 프로필 조회 중:', participantId);
              const userProfile = await firestoreService.getUserProfile(participantId);
              
              if (userProfile) {
                const participantInfo = {
                  id: participantId,
                  name: userProfile.profile?.nickname || userProfile.displayName || '익명',
                  profileImage: userProfile.profileImage || null,
                  joinDate: event.createdAt || new Date(),
                  isHost: event.organizerId === participantId
                };
                
                console.log('✅ 참여자 프로필 조회 성공:', {
                  participantId,
                  name: participantInfo.name,
                  isHost: participantInfo.isHost,
                  organizerId: event.organizerId
                });
                
                return participantInfo;
              } else {
                console.warn('⚠️ 참여자 프로필을 찾을 수 없음:', participantId);
                return {
                  id: participantId,
                  name: '익명',
                  profileImage: null,
                  joinDate: event.createdAt || new Date(),
                  isHost: event.organizerId === participantId
                };
              }
            } catch (error) {
              console.error('❌ 참여자 프로필 조회 실패:', participantId, error);
              return {
                id: participantId,
                name: '익명',
                profileImage: null,
                joinDate: event.createdAt || new Date(),
                isHost: event.organizerId === participantId
              };
            }
          })
        );

        setParticipants(participantProfiles);
        console.log('✅ 참여자 목록 로드 완료:', {
          total: participantProfiles.length,
          participants: participantProfiles.map(p => ({
            id: p.id,
            name: p.name,
            isHost: p.isHost
          }))
        });
      } catch (error) {
        console.error('❌ 참여자 목록 로드 실패:', error);
      } finally {
        setLoadingParticipants(false);
      }
    };

    fetchParticipants();
  }, [chatRoom.eventId, allEvents]);

  const sendMessage = async () => {
    if (!newMessage.trim() || !chatRoom.id || !user?.uid) {
      return;
    }

    // 사용자 프로필 정보 가져오기
    let senderName = '사용자';  // 기본값을 '나'에서 '사용자'로 변경
    let senderProfileImage = null;
    
    try {
      console.log('🔍 ChatScreen - sendMessage에서 사용자 프로필 조회 시작:', user.uid);
      const userProfile = await firestoreService.getUserProfile(user.uid);
      if (userProfile) {
        // 온보딩/프로필에서 입력한 닉네임을 우선적으로 사용
        senderName = userProfile.profile?.nickname || 
                    userProfile.profile?.displayName ||
                    userProfile.displayName || 
                    user?.email?.split('@')[0] || 
                    '사용자';
        senderProfileImage = userProfile.profileImage || null;
        
        console.log('✅ ChatScreen - sendMessage에서 senderName 결정:', {
          uid: user.uid,
          profileNickname: userProfile.profile?.nickname,
          profileDisplayName: userProfile.profile?.displayName,
          userDisplayName: userProfile.displayName,
          userEmail: user?.email,
          finalSenderName: senderName
        });
      }
    } catch (error) {
      console.error('❌ ChatScreen - sendMessage에서 사용자 프로필 조회 실패, 기본값 사용:', error);
      senderName = user?.displayName || user?.email?.split('@')[0] || '사용자';
    }

    const messageData = {
      text: newMessage.trim(),
      sender: senderName,
      senderId: user.uid,
      senderProfileImage: senderProfileImage,
      timestamp: new Date()
    };

    try {
      console.log('🔍 ChatScreen - 메시지 전송 시작:', messageData);
      
      // Firestore에 메시지 저장
      await firestoreService.sendMessage(chatRoom.id, messageData);
      
      // 채팅방의 다른 참여자들에게 알림 전송
      if (chatRoom.participants && Array.isArray(chatRoom.participants)) {
        const otherParticipants = chatRoom.participants.filter(participantId => 
          participantId !== user.uid
        );
        
        // 서버에서 푸시 알림을 전송하므로 클라이언트에서는 전송하지 않음
        // Firestore에 메시지가 저장되면 Cloud Function이 자동으로 알림을 전송합니다.
      }
      
      console.log('✅ ChatScreen - 메시지 전송 완료');
      setNewMessage('');
      
      // 자동 스크롤
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    } catch (error) {
      console.error('❌ ChatScreen - 메시지 전송 실패:', error);
      // 에러 처리 (사용자에게 알림 등)
    }
  };

  // 날짜 구분선이 있으므로 메시지에는 시각만 보여준다
  const formatTime = (timestamp) => {
    const date = toDate(timestamp);
    return date ? formatClock(date) : '';
  };

  // 채팅방 위쪽 모임 정보 줄 (진행 중인 모임일 때만)
  const eventStart = event ? parseEventStart(event) : null;
  const showEventStrip = !!event && event.status !== 'ended';
  const eventStripTitle = event
    ? [
        eventStart ? formatMyEventWhen(eventStart) : [event.date, event.time].filter(Boolean).join(' '),
        event.location,
      ].filter(Boolean).join(' · ')
    : '';
  const eventStripSub = event
    ? [
        event.distance ? `${event.distance}km` : null,
        event.pace || null,
        event.maxParticipants ? `${actualParticipantCount}/${event.maxParticipants}명` : `${actualParticipantCount}명`,
      ].filter(Boolean).join(' · ')
    : '';

  const handleOpenEvent = () => {
    if (!event) return;
    const toSerializable = (value) =>
      value && typeof value.toISOString === 'function' ? value.toISOString() : value;
    const isCreatedByMe = !!event.isCreatedByUser || event.organizerId === user?.uid;
    navigation.navigate('EventDetail', {
      event: {
        ...event,
        createdAt: toSerializable(event.createdAt),
        updatedAt: toSerializable(event.updatedAt),
        date: toSerializable(event.date),
      },
      isJoined: !isCreatedByMe && Array.isArray(event.participants) && event.participants.includes(user?.uid),
      isCreatedByMe,
    });
  };

  const renderMessageBody = (item) => {
    // item.sender는 이미 onChatMessagesSnapshot에서 처리된 정확한 닉네임
    const displaySender = item.sender;
    const isMyMessage = item.type === 'sent';
    const isSystemMessage = item.isSystemMessage || item.senderId === 'system';

    // EventContext의 연속성 정보 사용
    const showAvatarAndName = !isMyMessage && item.isFirstInGroup; // 그룹의 첫 번째 메시지에만 표시
    const showTime = item.showTimestamp; // EventContext에서 결정한 시간 표시 여부

    if (isSystemMessage) {
      return (
        <View style={styles.systemMessage}>
          <Text style={styles.systemMessageText}>{item.text}</Text>
        </View>
      );
    }

    if (isMyMessage) {
      return (
        <View style={[styles.myMessageRow, item.isConsecutive ? styles.messageRowTight : null]}>
          {showTime ? <Text style={styles.messageTime}>{formatTime(item.timestamp)}</Text> : null}
          <View style={[styles.messageBubble, styles.myMessageBubble, item.isConsecutive && styles.messageBubbleGrouped]}>
            <Text style={[styles.messageText, styles.myMessageText]}>{item.text}</Text>
          </View>
        </View>
      );
    }

    // 다른 사용자 메시지: 사진·이름은 묶음의 첫 메시지에만
    return (
      <View style={[styles.otherMessageRow, item.isConsecutive ? styles.messageRowTight : null]}>
        {showAvatarAndName ? (
          item.senderProfileImage ? (
            <Image
              source={{ uri: item.senderProfileImage }}
              style={styles.avatar}
              onError={() => console.warn('⚠️ 발신자 프로필 이미지 로딩 실패:', item.senderProfileImage)}
            />
          ) : (
            <View style={[styles.avatar, styles.avatarPlaceholder]}>
              <Ionicons name="person" size={16} color={colors.TEXT_SECONDARY} />
            </View>
          )
        ) : (
          <View style={styles.avatarSpacer} />
        )}

        <View style={styles.otherMessageContent}>
          {showAvatarAndName ? <Text style={styles.senderName}>{displaySender}</Text> : null}
          <View style={styles.bubbleAndTime}>
            <View style={[styles.messageBubble, styles.otherMessageBubble, !showAvatarAndName && styles.messageBubbleGrouped]}>
              <Text style={[styles.messageText, styles.otherMessageText]}>{item.text}</Text>
            </View>
            {showTime ? <Text style={styles.messageTime}>{formatTime(item.timestamp)}</Text> : null}
          </View>
        </View>
      </View>
    );
  };

  const renderMessage = ({ item, index }) => {
    // 날짜가 바뀌는 첫 메시지 위에 구분선을 넣는다
    const messageDate = toDate(item.timestamp);
    const previous = index > 0 ? messages[index - 1] : null;
    const showDayDivider = !!messageDate && (!previous || !isSameDay(previous.timestamp, item.timestamp));

    return (
      <View>
        {showDayDivider && (
          <View style={styles.dayDivider}>
            <Text style={styles.dayDividerText}>{formatDayDivider(messageDate)}</Text>
          </View>
        )}
        {renderMessageBody(item)}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar
        backgroundColor={colors.BACKGROUND}
        barStyle={isDark ? 'light-content' : 'dark-content'}
      />
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
      >
        {/* 채팅방 정보 헤더 */}
        <View style={styles.chatHeader}>
          <TouchableOpacity
            style={styles.headerButton}
            onPress={() => {
              if (returnToCommunity) {
                // CommunityTab으로 이동
                navigation.navigate('Main', {
                  screen: 'CommunityTab',
                  params: { activeTab: '채팅' }
                });
              } else {
                // 기본 뒤로가기
                navigation.goBack();
              }
            }}
            accessibilityRole="button"
            accessibilityLabel="뒤로"
          >
            <Ionicons name="arrow-back" size={24} color={colors.TEXT} />
          </TouchableOpacity>
          <View style={styles.chatInfo}>
            <Text style={styles.chatTitle} numberOfLines={1}>{chatRoom.title}</Text>
            <Text style={styles.participantsCount}>참여자 {actualParticipantCount}명</Text>
          </View>
          <TouchableOpacity
            style={styles.headerButton}
            onPress={() => setShowParticipantsModal(true)}
            accessibilityRole="button"
            accessibilityLabel="참여자 목록"
          >
            <Ionicons name="menu" size={24} color={colors.TEXT} />
          </TouchableOpacity>
        </View>

        {/* 모임 정보 줄 — 누르면 모임 상세로 */}
        {showEventStrip && (
          <TouchableOpacity
            style={styles.eventStrip}
            onPress={handleOpenEvent}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`모임 보기 ${eventStripTitle}`}
          >
            {event.imageUrl ? (
              <Image source={{ uri: event.imageUrl }} style={styles.eventStripThumb} resizeMode="cover" />
            ) : (
              <View style={[styles.eventStripThumb, styles.avatarPlaceholder]}>
                <Ionicons name="walk-outline" size={18} color={colors.TEXT_SECONDARY} />
              </View>
            )}
            <View style={styles.eventStripBody}>
              <Text style={styles.eventStripTitle} numberOfLines={1}>{eventStripTitle}</Text>
              {!!eventStripSub && <Text style={styles.eventStripSub} numberOfLines={1}>{eventStripSub}</Text>}
            </View>
            <Text style={styles.eventStripLink}>모임 보기</Text>
            <Ionicons name="chevron-forward" size={14} color={colors.TEXT_SECONDARY} />
          </TouchableOpacity>
        )}

        {/* 메시지 목록 */}
        {loadingMessages ? (
          <View style={styles.loadingContainer}>
            <Text style={styles.loadingText}>메시지를 불러오는 중...</Text>
          </View>
        ) : (
          <FlatList
            ref={flatListRef}
            data={messages}
            renderItem={renderMessage}
            keyExtractor={(item) => item.id.toString()}
            style={styles.messagesList}
            contentContainerStyle={styles.messagesContainer}
            showsVerticalScrollIndicator={false}
            onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
          />
        )}

        {/* 메시지 입력 */}
        <View style={styles.inputContainer}>
          <TextInput
            style={styles.textInput}
            value={newMessage}
            onChangeText={setNewMessage}
            placeholder="메시지를 입력하세요"
            placeholderTextColor={colors.TEXT_SECONDARY}
            multiline
            maxLength={500}
          />
          <TouchableOpacity
            style={[styles.sendButton, newMessage.trim() ? styles.sendButtonActive : styles.sendButtonInactive]}
            onPress={sendMessage}
            disabled={!newMessage.trim()}
            accessibilityRole="button"
            accessibilityLabel="보내기"
          >
            <Ionicons
              name="arrow-up"
              size={20}
              color={newMessage.trim() ? colors.ON_PRIMARY : colors.TEXT_SECONDARY}
            />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      {/* 참여자 목록 모달 */}
      <Modal
        visible={showParticipantsModal}
        animationType="none"
        transparent={true}
        onRequestClose={() => setShowParticipantsModal(false)}
      >
        <View style={styles.modalOverlay}>
          <Animated.View
            style={[
              styles.modalBackdrop,
              {
                opacity: participantsModalBackdropOpacity,
              },
            ]}
          />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>참여자 목록</Text>
              <TouchableOpacity 
                style={styles.closeButton}
                onPress={() => setShowParticipantsModal(false)}
              >
                <Ionicons name="close" size={24} color={colors.TEXT} />
              </TouchableOpacity>
            </View>
            
            <ScrollView style={styles.participantsList}>
              {loadingParticipants ? (
                <View style={styles.loadingContainer}>
                  <Text style={styles.loadingText}>참여자 목록을 불러오는 중...</Text>
                </View>
              ) : participants.length > 0 ? (
                participants.map((participant) => (
                  <View key={participant.id} style={styles.participantItem}>
                    <View style={styles.participantInfo}>
                      <View style={styles.participantAvatar}>
                        {participant.profileImage ? (
                          <Image 
                            source={{ uri: participant.profileImage }} 
                            style={styles.participantAvatarImage}
                            resizeMode="cover"
                            onError={() => console.warn('⚠️ 참여자 프로필 이미지 로딩 실패:', participant.profileImage)}
                          />
                        ) : (
                          <View style={styles.participantAvatarPlaceholder}>
                            <Ionicons name="person" size={20} color="#ffffff" />
                          </View>
                        )}
                      </View>
                      <View style={styles.participantDetails}>
                          <View style={styles.hostNameRow}>
                            {participant.isHost && (
                              <MaterialCommunityIcons name="crown" size={16} color="#FFD700" style={styles.hostCrownAbsolute} />
                            )}
                            <Text style={[styles.participantName, participant.isHost && styles.participantNameWithCrown]}>
                              {participant.name}
                            </Text>
                          </View>
                        </View>
                    </View>
                    <Text style={styles.participantJoinDate}>
                      {participant.joinDate.toLocaleDateString('ko-KR')} 참여
                    </Text>
                  </View>
                ))
              ) : (
                <View style={styles.emptyContainer}>
                  <Text style={styles.emptyText}>참여자가 없습니다.</Text>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

// 밝은 테마에서는 시안 글자가 잘 안 보여 시안은 내 말풍선·보내기 버튼 바탕에만 쓴다.
const createStyles = (colors, isDark) => {
  const cardBg = isDark ? colors.CARD : colors.SURFACE;
  const otherBubbleBg = isDark ? colors.SURFACE : colors.BORDER;

  return StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.BACKGROUND,
  },
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: colors.BACKGROUND,
    borderBottomWidth: 1,
    borderBottomColor: colors.BORDER,
  },
  headerButton: {
    padding: 8,
  },
  chatInfo: {
    flex: 1,
    minWidth: 0,
  },
  chatTitle: {
    fontSize: 16,
    fontFamily: 'Pretendard-SemiBold',
    color: colors.TEXT,
  },
  participantsCount: {
    marginTop: 1,
    fontSize: 12,
    fontFamily: 'Pretendard-Regular',
    color: colors.TEXT_SECONDARY,
  },

  // 모임 정보 줄
  eventStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 12,
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: cardBg,
  },
  eventStripThumb: {
    width: 36,
    height: 36,
    borderRadius: 9,
    backgroundColor: colors.BANNER_PLACEHOLDER,
  },
  eventStripBody: {
    flex: 1,
    minWidth: 0,
  },
  eventStripTitle: {
    fontSize: 13,
    fontFamily: 'Pretendard-SemiBold',
    color: colors.TEXT,
  },
  eventStripSub: {
    marginTop: 1,
    fontSize: 12,
    fontFamily: 'Pretendard-Regular',
    color: colors.TEXT_SECONDARY,
  },
  eventStripLink: {
    fontSize: 12,
    fontFamily: 'Pretendard-SemiBold',
    color: colors.TEXT_SECONDARY_STRONG,
  },

  // 메시지
  messagesList: {
    flex: 1,
  },
  messagesContainer: {
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  dayDivider: {
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 8,
  },
  dayDividerText: {
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: cardBg,
    fontSize: 11,
    fontFamily: 'Pretendard-Regular',
    color: colors.TEXT_SECONDARY,
  },
  systemMessage: {
    alignItems: 'center',
    marginVertical: 8,
    paddingHorizontal: 16,
  },
  systemMessageText: {
    fontSize: 12,
    lineHeight: 17,
    fontFamily: 'Pretendard-Regular',
    color: colors.TEXT_SECONDARY,
    textAlign: 'center',
  },
  myMessageRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'flex-end',
    gap: 6,
    marginTop: 10,
  },
  otherMessageRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 10,
  },
  messageRowTight: {
    marginTop: 3,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  avatarPlaceholder: {
    backgroundColor: otherBubbleBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarSpacer: {
    width: 34,
  },
  otherMessageContent: {
    flex: 1,
    minWidth: 0,
  },
  senderName: {
    marginBottom: 3,
    fontSize: 12,
    fontFamily: 'Pretendard-Medium',
    color: colors.TEXT_SECONDARY,
  },
  bubbleAndTime: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
  },
  messageBubble: {
    flexShrink: 1,
    maxWidth: '78%',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
  },
  myMessageBubble: {
    backgroundColor: colors.PRIMARY,
    borderTopRightRadius: 4,
  },
  otherMessageBubble: {
    backgroundColor: otherBubbleBg,
    borderTopLeftRadius: 4,
  },
  // 묶음의 두 번째 메시지부터는 모서리를 모두 둥글게
  messageBubbleGrouped: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  messageText: {
    fontSize: 15,
    lineHeight: 21,
    fontFamily: 'Pretendard-Regular',
  },
  myMessageText: {
    color: colors.ON_PRIMARY,
  },
  otherMessageText: {
    color: colors.TEXT,
  },
  messageTime: {
    fontSize: 10,
    fontFamily: 'Pretendard-Regular',
    color: colors.TEXT_SECONDARY,
    marginBottom: 2,
  },

  // 입력칸
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.BACKGROUND,
    borderTopWidth: 1,
    borderTopColor: colors.BORDER,
  },
  textInput: {
    flex: 1,
    minHeight: 42,
    maxHeight: 100,
    paddingHorizontal: 14,
    paddingTop: 11,
    paddingBottom: 11,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: cardBg,
    color: colors.TEXT,
    fontSize: 15,
    fontFamily: 'Pretendard-Regular',
  },
  sendButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonActive: {
    backgroundColor: colors.PRIMARY,
  },
  sendButtonInactive: {
    backgroundColor: otherBubbleBg,
  },
  // 모달 스타일
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  modalContent: {
    backgroundColor: colors.SURFACE,
    borderRadius: 16,
    width: '90%',
    maxHeight: '80%',
    padding: 0,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.BORDER,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '500',
    color: colors.TEXT,
  },
  closeButton: {
    padding: 4,
  },
  participantsList: {
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  participantItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.BORDER,
  },
  participantInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  participantAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#6B7280',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    overflow: 'hidden',
  },
  participantAvatarImage: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  participantAvatarPlaceholder: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#6B7280',
    alignItems: 'center',
    justifyContent: 'center',
  },
  participantInitial: {
    fontSize: 16,
    fontWeight: '500',
    color: '#ffffff',
  },
  participantDetails: {
    flex: 1,
  },
  participantName: {
    fontSize: 16,
    fontWeight: '500',
    color: colors.TEXT,
    marginBottom: 2,
  },
  hostNameRow: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
  },
  hostCrownAbsolute: {
    position: 'absolute',
    left: 0,
    top: -1,
  },
  participantNameWithCrown: {
    paddingLeft: 22,
  },
  hostEmoji: {
    marginRight: 6,
    fontSize: 16,
  },
  participantStatus: {
    fontSize: 12,
    color: colors.TEXT_SECONDARY,
  },
  participantJoinDate: {
    fontSize: 12,
    color: colors.TEXT_SECONDARY,
  },
  hostBadge: {
    fontSize: 12,
    color: colors.PRIMARY,
    fontWeight: '500',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
  },
  loadingText: {
    fontSize: 16,
    color: colors.TEXT_SECONDARY,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyText: {
    fontSize: 16,
    color: colors.TEXT_SECONDARY,
  },
  });
};

export default ChatScreen;
