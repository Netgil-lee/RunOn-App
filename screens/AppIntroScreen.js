import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../contexts/AuthContext';
import * as Notifications from 'expo-notifications';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { getAppleFitnessService } from '../services/getAppleFitnessService';
import { useTheme } from '../contexts/ThemeContext';

// 온보딩 마지막 화면: 알림·건강 데이터 권한 확인 후 온보딩 완료 처리
// 알림 종류별 켜기/끄기는 기본값(모두 켬)으로 시작하고 설정 화면에서 바꾼다
// 스펙: design/onboarding-redesign/README.md
const AppIntroScreen = ({ navigation, route }) => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  // HealthKit(iOS) 전용 모듈. Android에서는 null이라 건강 카드를 그리지 않는다
  const appleFitnessService = getAppleFitnessService();

  const nickname = route?.params?.nickname;

  const [notificationPermission, setNotificationPermission] = useState(false);
  const [healthKitStatus, setHealthKitStatus] = useState({
    isChecking: false,
    hasPermissions: false,
    error: null
  });
  const [isFinishing, setIsFinishing] = useState(false);

  const { completeOnboarding, onboardingCompleted, user } = useAuth();

  useEffect(() => {
    checkNotificationPermission();
    checkHealthKitStatus();
  }, []);

  const checkNotificationPermission = async () => {
    try {
      const { status } = await Notifications.getPermissionsAsync();
      setNotificationPermission(status === 'granted');
    } catch (error) {
      console.error('❌ 알림 권한 확인 실패:', error);
      // 에러 발생 시에도 앱 진행에 문제가 없도록 false로 설정
      setNotificationPermission(false);
    }
  };

  // HealthKit 상태 확인
  const checkHealthKitStatus = async () => {
    try {
      setHealthKitStatus(prev => ({ ...prev, isChecking: true }));

      // HealthKit 모듈 안전성 체크
      if (!appleFitnessService || typeof appleFitnessService.checkPermissions !== 'function') {
        console.warn('⚠️ HealthKit 서비스가 사용할 수 없습니다.');
        setHealthKitStatus({
          isChecking: false,
          hasPermissions: false,
          error: 'HealthKit 서비스 사용 불가'
        });
        return;
      }

      const status = await appleFitnessService.checkPermissions();
      setHealthKitStatus({
        isChecking: false,
        hasPermissions: status.hasPermissions,
        error: status.error
      });
    } catch (error) {
      console.error('❌ HealthKit 상태 확인 실패:', error);
      setHealthKitStatus({
        isChecking: false,
        hasPermissions: false,
        error: error.message
      });
    }
  };

  // HealthKit 권한 요청 (결과는 카드 상태로 보여 주고, 실패했을 때만 안내한다)
  const handleHealthKitAccess = async () => {
    if (!appleFitnessService) return;
    try {
      const granted = await appleFitnessService.requestPermissions();
      if (granted) {
        await checkHealthKitStatus();
      } else {
        Alert.alert(
          '권한 거부됨',
          'HealthKit 권한 허용에 실패했습니다.\n\n설정 > 개인정보 보호 및 보안 > 건강에서 수동으로 허용해주세요.',
          [{ text: '확인' }]
        );
      }
    } catch (error) {
      console.error('❌ HealthKit 권한 요청 실패:', error);
      Alert.alert(
        '권한 요청 실패',
        'HealthKit 권한 요청 중 오류가 발생했습니다.',
        [{ text: '확인' }]
      );
    }
  };

  // 알림 권한 요청
  const requestNotificationPermission = async () => {
    try {
      const { status } = await Notifications.requestPermissionsAsync();
      setNotificationPermission(status === 'granted');

      if (status !== 'granted') {
        Alert.alert(
          '알림 권한 거부',
          '알림 권한이 거부되었습니다. 설정에서 알림을 활성화할 수 있습니다.',
          [{ text: '확인' }]
        );
      }
    } catch (error) {
      console.error('❌ 알림 권한 요청 실패:', error);
      Alert.alert(
        '알림 설정',
        '알림 기능을 사용하려면 기기 설정에서 앱 알림을 활성화해주세요.',
        [{ text: '확인' }]
      );
    }
  };

  // 온보딩 완료 처리 후 홈화면으로 이동
  const handleNext = async () => {
    if (isFinishing) return;
    setIsFinishing(true);

    try {
      // TestFlight 환경에서 사용자 상태 재확인
      if (!__DEV__ && (!user || !user.uid)) {
        console.error('❌ TestFlight: 사용자 정보 누락');
        Alert.alert(
          '사용자 정보 오류',
          '사용자 정보를 찾을 수 없습니다. 앱을 다시 시작해주세요.',
          [{ text: '확인' }]
        );
        return;
      }

      // 온보딩 완료 처리 (타임아웃 설정)
      const result = await Promise.race([
        completeOnboarding(),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('온보딩 완료 처리 시간 초과')), 10000)
        )
      ]);

      if (result) {
        // TestFlight 환경에서 상태 동기화 대기
        if (!__DEV__) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }

        navigation.reset({
          index: 0,
          routes: [{ name: 'Main' }],
        });
      } else {
        Alert.alert(
          '온보딩 완료 오류',
          '온보딩 완료 처리에 실패했습니다. 다시 시도해주세요.',
          [{ text: '확인' }]
        );
      }
    } catch (error) {
      console.error('❌ 온보딩 완료 처리 실패:', error);
      console.error('❌ 에러 상세 정보:', {
        message: error.message,
        code: error.code,
        userExists: !!user,
        userUid: user?.uid,
        onboardingCompleted: onboardingCompleted,
      });

      Alert.alert(
        '설정 저장 오류',
        '온보딩 완료 처리 중 문제가 발생했습니다. 다시 시도해주세요.',
        [
          { text: '다시 시도', onPress: handleNext },
          { text: '취소', style: 'cancel' }
        ]
      );
    } finally {
      setIsFinishing(false);
    }
  };

  const renderPermissionCard = ({ icon, title, description, granted, actionLabel, onPress, disabled }) => (
    <View style={styles.card}>
      <View style={styles.cardIcon}>
        <Ionicons name={icon} size={24} color={colors.TEXT} />
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardTitle}>{title}</Text>
        <Text style={styles.cardDescription}>{description}</Text>
      </View>
      {granted ? (
        <View style={styles.grantedBox}>
          <Ionicons name="checkmark" size={16} color={colors.SUCCESS} />
          <Text style={styles.grantedText}>허용됨</Text>
        </View>
      ) : (
        <TouchableOpacity
          style={styles.allowButton}
          onPress={onPress}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`${title} ${actionLabel}`}
        >
          <Text style={styles.allowButtonText}>{actionLabel}</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title}>{nickname ? `${nickname} 님, 환영해요` : '환영해요'}</Text>
        <Text style={styles.subtitle}>
          {appleFitnessService
            ? '마지막으로 두 가지만 확인할게요. 지금 건너뛰어도 설정에서 켤 수 있어요.'
            : '마지막으로 알림만 확인할게요. 지금 건너뛰어도 설정에서 켤 수 있어요.'}
        </Text>

        <View style={styles.cardList}>
          {renderPermissionCard({
            icon: 'notifications-outline',
            title: '알림',
            description: '모임 일정, 채팅, 날씨 변화를 알려 드려요.',
            granted: notificationPermission,
            actionLabel: '허용',
            onPress: requestNotificationPermission,
          })}
          {!!appleFitnessService && renderPermissionCard({
            icon: 'heart-outline',
            title: 'Apple 건강 연동',
            description: '러닝 기록을 가져오고, RunOn에서 달린 기록을 저장해요.',
            granted: healthKitStatus.hasPermissions,
            actionLabel: '연결',
            onPress: handleHealthKitAccess,
            disabled: healthKitStatus.isChecking,
          })}
        </View>

        <Text style={styles.hint}>
          알림 종류(소식·모임·커뮤니티·날씨·안전)는 모두 켜진 상태로 시작하고, 설정에서 하나씩 끌 수 있어요.
        </Text>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: 16 + insets.bottom }]}>
        <TouchableOpacity
          style={[styles.nextButton, isFinishing && styles.nextButtonDisabled]}
          onPress={handleNext}
          disabled={isFinishing}
          accessibilityRole="button"
        >
          {isFinishing ? (
            <ActivityIndicator color={colors.ON_PRIMARY} />
          ) : (
            <Text style={styles.nextButtonText}>RunOn 시작하기</Text>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const createStyles = (colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.BACKGROUND,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 24,
  },
  title: {
    fontSize: 26,
    lineHeight: 34,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  subtitle: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 22,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  cardList: {
    marginTop: 28,
    gap: 12,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: colors.SURFACE,
  },
  cardIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.PRIMARY + '22',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 16,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  cardDescription: {
    marginTop: 3,
    fontSize: 13,
    lineHeight: 18,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  grantedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  grantedText: {
    fontSize: 14,
    color: colors.SUCCESS,
    fontFamily: 'Pretendard-Bold',
  },
  allowButton: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.TEXT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  allowButtonText: {
    fontSize: 15,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  hint: {
    marginTop: 28,
    fontSize: 13,
    lineHeight: 18,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
  },
  nextButton: {
    height: 54,
    borderRadius: 14,
    backgroundColor: colors.PRIMARY,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextButtonDisabled: {
    opacity: 0.45,
  },
  nextButtonText: {
    fontSize: 17,
    color: colors.ON_PRIMARY,
    fontFamily: 'Pretendard-Bold',
  },
});

export default AppIntroScreen;
