import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  Image,
  Animated,
  Dimensions,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../contexts/AuthContext';
import { useNotificationSettings } from '../contexts/NotificationSettingsContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import blacklistService from '../services/blacklistService';
import { getAppleFitnessService } from '../services/getAppleFitnessService';
import healthConnectService from '../services/healthConnectService';
import TermsPrivacyModal from '../components/TermsPrivacyModal';
import { useTheme } from '../contexts/ThemeContext';
import ShortcutIcon from '../components/home/ShortcutIcon';
import * as Application from 'expo-application';
import SlideToggle from '../components/SlideToggle';

// 플랫폼별 건강데이터 서비스 (iOS: HealthKit, Android: Google Health Connect)
const HEALTH_SERVICE_LABEL = Platform.OS === 'android' ? 'Google Health Connect' : 'HealthKit';

const SettingsScreen = ({ navigation }) => {
  const { colors, isDark, toggleTheme } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  // 테마 전환 크로스페이드 — 현재 화면을 스냅샷으로 덮고 새 테마가 렌더되는 동안 페이드아웃
  const screenRef = React.useRef(null);
  const fadeOverlayOpacity = React.useRef(new Animated.Value(0)).current;
  const [fadeSnapshotUri, setFadeSnapshotUri] = useState(null);
  const isTransitioningRef = React.useRef(false);

  const handleThemeToggle = async () => {
    if (isTransitioningRef.current) return;
    isTransitioningRef.current = true;
    try {
      const uri = await captureRef(screenRef, {
        format: 'jpg',
        quality: 0.6,
        width: Math.round(SCREEN_W / 2),
        height: Math.round(SCREEN_H / 2),
      });
      fadeOverlayOpacity.setValue(1);
      setFadeSnapshotUri(uri); // 스냅샷이 그려진 뒤 onLoad에서 전환
    } catch {
      toggleTheme();
      isTransitioningRef.current = false;
    }
  };

  // 스냅샷이 화면을 덮어 그려진 직후 — 테마 전환 + 스냅샷 페이드아웃
  const handleOverlayLoaded = () => {
    toggleTheme();
    Animated.timing(fadeOverlayOpacity, {
      toValue: 0,
      duration: 300,
      useNativeDriver: true,
    }).start(() => {
      setFadeSnapshotUri(null);
      isTransitioningRef.current = false;
    });
  };

  const { user, logout } = useAuth();
  const { settings, toggleSetting, updateSetting } = useNotificationSettings();

  const [modalVisible, setModalVisible] = useState(false);
  const [modalType, setModalType] = useState('privacy'); // 'privacy' or 'child-safety'
  
  const [otherSettings, setOtherSettings] = useState({
    privacy: {
      profileVisibility: 'public',
      locationSharing: true,
      activitySharing: true
    },
    matching: {
      maxDistance: 5,
      levelRange: 'all',
      timeFlexibility: 30
    },
    preferences: {
      units: 'metric',
      theme: 'light',
      language: 'ko'
    }
  });

  const [blacklist, setBlacklist] = useState([]);
  const [loadingBlacklist, setLoadingBlacklist] = useState(false);
  const [healthKitStatus, setHealthKitStatus] = useState({
    isAvailable: false,
    hasPermissions: false,
    isChecking: false
  });

  const toggleOtherSetting = (category, key) => {
    setOtherSettings(prev => ({
      ...prev,
      [category]: {
        ...prev[category],
        [key]: !prev[category][key]
      }
    }));
  };

  const updateOtherSetting = (category, key, value) => {
    setOtherSettings(prev => ({
      ...prev,
      [category]: {
        ...prev[category],
        [key]: value
      }
    }));
  };

  // 블랙리스트 조회
  const fetchBlacklist = async () => {
    if (!user?.uid) return;
    
    try {
      setLoadingBlacklist(true);
      const blacklistData = await blacklistService.getBlacklist(user.uid);
      setBlacklist(blacklistData);
    } catch (error) {
      console.log('블랙리스트 조회 실패 (빈 배열로 처리):', error.message);
      setBlacklist([]); // 빈 배열로 설정
    } finally {
      setLoadingBlacklist(false);
    }
  };

  // 차단 해제
  const handleUnblockUser = (blockedUser) => {
    Alert.alert(
      '차단 해제',
      `"${blockedUser.blockedUserName}"님의 차단을 해제하시겠습니까?`,
      [
        {
          text: '취소',
          style: 'cancel'
        },
        {
          text: '해제',
          style: 'default',
          onPress: async () => {
            try {
              await blacklistService.unblockUser(user.uid, blockedUser.blockedUserId);
              await fetchBlacklist(); // 블랙리스트 다시 조회
              Alert.alert('해제 완료', '차단이 해제되었습니다.');
            } catch (error) {
              console.error('차단 해제 실패:', error);
              Alert.alert('해제 실패', error.message || '차단 해제 중 오류가 발생했습니다.');
            }
          }
        }
      ]
    );
  };

  // 차단된 사용자 관리 화면으로 이동
  const handleBlacklistManagement = () => {
    // Date 객체를 문자열로 변환하여 직렬화 문제 해결
    const serializedBlacklist = blacklist.map(item => ({
      ...item,
      blockedAt: item.blockedAt instanceof Date ? item.blockedAt.toISOString() : item.blockedAt
    }));
    
    navigation.navigate('BlacklistManagement', { 
      blacklist: serializedBlacklist, 
      onRefresh: fetchBlacklist 
    });
  };

  // 컴포넌트 마운트 시 블랙리스트 조회 및 HealthKit 상태 확인
  useEffect(() => {
    fetchBlacklist();
    checkHealthKitStatus();
  }, [user?.uid]);

  // HealthKit 상태 확인
  const checkHealthKitStatus = async () => {
    try {
      setHealthKitStatus(prev => ({ ...prev, isChecking: true }));

      // Android: Google Health Connect 권한 상태 확인
      if (Platform.OS === 'android') {
        const status = await healthConnectService.checkPermissions();
        setHealthKitStatus({
          isAvailable: status.isAvailable,
          hasPermissions: status.hasPermissions,
          isChecking: false,
        });
        console.log('🏥 Health Connect 상태:', status);
        return;
      }

      const appleFitnessService = getAppleFitnessService();
      // HealthKit 모듈 안전성 체크
      if (!appleFitnessService || typeof appleFitnessService.checkPermissions !== 'function') {
        console.warn('⚠️ HealthKit 서비스가 사용할 수 없습니다.');
        setHealthKitStatus({
          isAvailable: false,
          hasPermissions: false,
          isChecking: false
        });
        return;
      }
      
      const status = await appleFitnessService.checkPermissions();
      
      setHealthKitStatus({
        isAvailable: status.isAvailable,
        hasPermissions: status.hasPermissions,
        isChecking: false
      });
      
      console.log('🏥 HealthKit 상태:', status);
    } catch (error) {
      console.error('❌ HealthKit 상태 확인 실패:', error);
      setHealthKitStatus({
        isAvailable: false,
        hasPermissions: false,
        isChecking: false
      });
    }
  };

  // HealthKit 권한 요청
  const handleHealthKitAccess = async () => {
    try {
      // Android: Google Health Connect 연동/권한 요청
      if (Platform.OS === 'android') {
        if (healthKitStatus.hasPermissions) {
          Alert.alert(
            '건강데이터 접근',
            '이미 Google Health Connect 권한이 허용되어 있습니다.\n\n러닝 데이터가 자동으로 동기화됩니다.',
            [{ text: '확인' }]
          );
          return;
        }

        Alert.alert(
          '건강데이터 접근',
          'Google Health Connect에서 러닝 데이터를 가져오기 위해 건강 데이터 접근 권한이 필요합니다.\n\n허용하시겠습니까?',
          [
            { text: '취소', style: 'cancel' },
            {
              text: '허용',
              onPress: async () => {
                try {
                  const success = await healthConnectService.requestPermissions();
                  if (success) {
                    Alert.alert(
                      '권한 허용 완료',
                      'Google Health Connect 권한이 허용되었습니다.\n\n러닝 데이터가 자동으로 동기화됩니다.',
                      [{ text: '확인' }]
                    );
                  } else {
                    Alert.alert(
                      '권한 허용 실패',
                      'Google Health Connect 권한을 허용하지 못했습니다.\n\nHealth Connect 앱(또는 설정 > 보안 및 개인정보 > Health Connect)에서 RunOn의 권한을 직접 허용해주세요.',
                      [{ text: '확인' }]
                    );
                  }
                  // 허용 여부와 무관하게 최신 상태 반영
                  await checkHealthKitStatus();
                } catch (error) {
                  console.error('❌ Health Connect 권한 요청 실패:', error);
                  Alert.alert('오류', 'Google Health Connect 권한 요청 중 오류가 발생했습니다.', [{ text: '확인' }]);
                }
              },
            },
          ]
        );
        return;
      }

      if (healthKitStatus.hasPermissions) {
        Alert.alert(
          '건강데이터 접근',
          '이미 HealthKit 권한이 허용되어 있습니다.\n\n러닝 데이터가 자동으로 동기화됩니다.',
          [{ text: '확인' }]
        );
        return;
      }

      Alert.alert(
        '건강데이터 접근',
        'HealthKit에서 러닝 데이터를 가져오기 위해 건강 데이터 접근 권한이 필요합니다.\n\n허용하시겠습니까?',
        [
          { text: '취소', style: 'cancel' },
          { 
            text: '허용', 
            onPress: async () => {
              try {
                const appleFitnessService = getAppleFitnessService();
                if (!appleFitnessService) {
                  Alert.alert('오류', 'HealthKit을 이 기기에서 사용할 수 없습니다.', [{ text: '확인' }]);
                  return;
                }
                const success = await appleFitnessService.requestPermissions();
                if (success) {
                  Alert.alert(
                    '권한 허용 완료',
                    'HealthKit 권한이 허용되었습니다.\n\n러닝 데이터가 자동으로 동기화됩니다.',
                    [{ text: '확인' }]
                  );
                  // 상태 다시 확인
                  await checkHealthKitStatus();
                } else {
                  Alert.alert(
                    '권한 허용 실패',
                    'HealthKit 권한 허용에 실패했습니다.\n\n설정 > 개인정보 보호 및 보안 > 건강에서 수동으로 허용해주세요.',
                    [{ text: '확인' }]
                  );
                }
              } catch (error) {
                console.error('❌ HealthKit 권한 요청 실패:', error);
                Alert.alert(
                  '오류',
                  'HealthKit 권한 요청 중 오류가 발생했습니다.',
                  [{ text: '확인' }]
                );
              }
            }
          }
        ]
      );
    } catch (error) {
      console.error('❌ HealthKit 접근 처리 실패:', error);
      Alert.alert(
        '오류',
        'HealthKit 접근 처리 중 오류가 발생했습니다.',
        [{ text: '확인' }]
      );
    }
  };


  const handleLogout = async () => {
    Alert.alert(
      '로그아웃',
      '정말 로그아웃하시겠습니까?',
      [
        { text: '취소', style: 'cancel' },
        { 
          text: '로그아웃', 
          style: 'destructive',
          onPress: async () => {
            try {
              console.log('🚪 SettingsScreen: 로그아웃 시작');
              await logout();
              console.log('✅ SettingsScreen: 로그아웃 완료');
              // 로그아웃 성공 시 별도 알림 없이 자동으로 로그인 화면으로 이동
            } catch (error) {
              console.error('❌ SettingsScreen: 로그아웃 실패', error);
              Alert.alert('로그아웃 실패', '로그아웃 중 오류가 발생했습니다. 다시 시도해주세요.');
            }
          }
        }
      ]
    );
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      '계정 삭제',
      '계정을 영구적으로 삭제하시겠습니까?\n\n삭제된 계정은 복구할 수 없습니다.',
      [
        { text: '취소', style: 'cancel' },
        { 
          text: '삭제', 
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              '최종 확인',
              '정말로 계정을 삭제하시겠습니까?',
              [
                { text: '취소', style: 'cancel' },
                { 
                  text: '삭제', 
                  style: 'destructive',
                  onPress: async () => {
                    try {
                      // TODO: 실제 계정 삭제 로직 구현
                      Alert.alert('계정 삭제', '계정 삭제 기능이 곧 추가됩니다.');
                    } catch (error) {
                      Alert.alert('오류', '계정 삭제 중 오류가 발생했습니다.');
                    }
                  }
                }
              ]
            );
          }
        }
      ]
    );
  };

  // 한 줄: 제목(+짧은 설명) · 오른쪽 값/스위치/화살표 (스펙: design/settings-feed-redesign/README.md)
  const renderRow = ({ title, note, value, valueColor, onPress, danger, right, showArrow }, index) => {
    const content = (
      <>
        <Text style={[styles.rowTitle, danger && styles.rowTitleDanger]} numberOfLines={1}>
          {title}
          {note ? <Text style={styles.rowNote}> · {note}</Text> : null}
        </Text>
        {value ? <Text style={[styles.rowValue, valueColor && { color: valueColor }]}>{value}</Text> : null}
        {right}
        {showArrow && <Ionicons name="chevron-forward" size={18} color={colors.TEXT_SECONDARY} />}
      </>
    );
    const rowStyle = [styles.row, index > 0 && styles.rowDivider];

    return onPress ? (
      <TouchableOpacity key={title} style={rowStyle} onPress={onPress} activeOpacity={0.7} accessibilityRole="button">
        {content}
      </TouchableOpacity>
    ) : (
      <View key={title} style={rowStyle}>{content}</View>
    );
  };

  const renderGroup = (title, rows) => (
    <View>
      <Text style={styles.groupTitle}>{title}</Text>
      <View style={styles.group}>{rows.map(renderRow)}</View>
    </View>
  );

  const notificationRow = (key, title, note) => ({
    title,
    note,
    onPress: () => toggleSetting('notifications', key),
    right: (
      // Android는 기존의 슬라이드 스위치를 그대로 쓴다
      <SlideToggle
        value={!!settings.notifications[key]}
        onValueChange={() => toggleSetting('notifications', key)}
      />
    ),
  });

  const openModal = (type) => {
    setModalType(type);
    setModalVisible(true);
  };

  const closeModal = () => {
    setModalVisible(false);
  };

  return (
    <View style={{ flex: 1 }}>
    <View ref={screenRef} collapsable={false} style={styles.container}>
      {/* 헤더 */}
      <SafeAreaView edges={['top']}>
        <View style={styles.headerContent}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="뒤로"
          >
            <Ionicons name="chevron-back" size={24} color={colors.TEXT} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>설정</Text>
          <View style={styles.headerSpacer} />
        </View>
      </SafeAreaView>

      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* 러논 멤버스 */}
        <TouchableOpacity
          style={styles.membersCard}
          onPress={() => navigation.navigate('Premium')}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <ShortcutIcon name="members" size={48} />
          <View style={styles.membersBody}>
            <Text style={styles.membersTitle}>러논 멤버스</Text>
            <Text style={styles.membersText}>구독하고 다양한 혜택을 누려보세요</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.TEXT_SECONDARY} />
        </TouchableOpacity>

        {renderGroup('알림', [
          notificationRow('meetingReminder', '모임'),
          notificationRow('chatNotification', '채팅'),
          notificationRow('newMember', '커뮤니티', '좋아요·댓글'),
          notificationRow('weatherAlert', '날씨'),
          notificationRow('safetyAlert', '안전', '한강 주변'),
          notificationRow('newsNotification', '소식', '새 기능·이벤트'),
        ])}

        {renderGroup('화면·연동', [
          {
            title: '화면 모드',
            right: (
              <View style={styles.modeSeg} accessibilityRole="radiogroup">
                {[{ dark: true, label: '다크' }, { dark: false, label: '라이트' }].map((option) => {
                  const selected = isDark === option.dark;
                  return (
                    <TouchableOpacity
                      key={option.label}
                      style={[styles.modeSegItem, selected && styles.modeSegItemOn]}
                      onPress={() => {
                        if (!selected) handleThemeToggle();
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                    >
                      <Text style={[styles.modeSegText, selected && styles.modeSegTextOn]}>{option.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ),
          },
          {
            title: Platform.OS === 'android' ? 'Health Connect' : 'Apple 건강',
            value: healthKitStatus.isChecking ? '확인 중' : healthKitStatus.hasPermissions ? '연결됨' : '연결 안 됨',
            valueColor: !healthKitStatus.isChecking && healthKitStatus.hasPermissions ? colors.SUCCESS : undefined,
            onPress: handleHealthKitAccess,
            showArrow: true,
          },
          {
            title: '차단한 사용자',
            value: `${blacklist.length} / 3명`,
            onPress: handleBlacklistManagement,
            showArrow: true,
          },
        ])}

        {renderGroup('도움말', [
          { title: '앱 사용 가이드', onPress: () => navigation.navigate('AppGuide'), showArrow: true },
          {
            title: '고객지원',
            onPress: () => Alert.alert('고객지원', '고객지원 기능이 곧 추가됩니다.'),
            showArrow: true,
          },
        ])}

        {renderGroup('약관 및 정책', [
          { title: '이용약관', onPress: () => openModal('terms'), showArrow: true },
          { title: '개인정보 처리방침', onPress: () => openModal('privacy'), showArrow: true },
          { title: '아동 안전 정책', onPress: () => openModal('child-safety'), showArrow: true },
          { title: '버전', value: Application.nativeApplicationVersion },
        ])}

        {renderGroup('계정', [
          { title: '로그아웃', onPress: handleLogout },
          { title: '계정 삭제', onPress: handleDeleteAccount, danger: true },
        ])}
      </ScrollView>
      
      {/* 모달 */}
      <TermsPrivacyModal
        visible={modalVisible}
        onClose={closeModal}
        type={modalType}
      />
    </View>
      {/* 테마 전환 크로스페이드 오버레이 (스냅샷이 새 테마 위에서 페이드아웃) */}
      {fadeSnapshotUri && (
        <Animated.Image
          source={{ uri: fadeSnapshotUri }}
          style={[StyleSheet.absoluteFill, { opacity: fadeOverlayOpacity }]}
          pointerEvents="none"
          resizeMode="cover"
          onLoad={handleOverlayLoaded}
        />
      )}
    </View>
  );
};

const createStyles = (colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.BACKGROUND,
  },
  headerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingTop: 8,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 17,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  headerSpacer: {
    width: 44,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 48,
    gap: 22,
  },
  // 러논 멤버스 (프리미엄 핑크)
  membersCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.PINK,
    backgroundColor: colors.SURFACE,
  },
  membersBody: {
    flex: 1,
  },
  membersTitle: {
    fontSize: 16,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  membersText: {
    marginTop: 2,
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  // 묶음
  groupTitle: {
    marginLeft: 4,
    marginBottom: 8,
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-SemiBold',
  },
  group: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: colors.SURFACE,
    overflow: 'hidden',
  },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
  },
  rowDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.BORDER,
  },
  rowTitle: {
    flex: 1,
    fontSize: 16,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Regular',
  },
  rowTitleDanger: {
    color: colors.ERROR,
  },
  rowNote: {
    fontSize: 14,
    color: colors.TEXT_SECONDARY,
  },
  rowValue: {
    fontSize: 14,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  // 화면 모드 두 칸 선택
  modeSeg: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.BORDER,
    overflow: 'hidden',
  },
  modeSegItem: {
    minHeight: 36,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeSegItemOn: {
    backgroundColor: colors.PRIMARY + '33',
  },
  modeSegText: {
    fontSize: 14,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  modeSegTextOn: {
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
});

export default SettingsScreen; 