import React, { useCallback, useEffect, useRef, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Linking, Platform, StyleSheet, Text, View, StatusBar } from 'react-native';
import * as Network from 'expo-network';
import * as SplashScreen from 'expo-splash-screen';
import Constants from 'expo-constants';
import * as Font from 'expo-font';
import { doc, getDoc } from 'firebase/firestore';

import AppNavigator from './navigation/AppNavigator';
import firebaseService from './config/firebase';
import { firestore } from './config/firebase';
import pushNotificationService from './services/pushNotificationService';
import { checkForceUpdate } from './services/appUpdateService';
import ForceUpdateModal from './components/ForceUpdateModal';
import { AuthProvider } from './contexts/AuthContext';
import { NetworkProvider } from './contexts/NetworkContext';
import { EventProvider } from './contexts/EventContext';
import { CommunityProvider } from './contexts/CommunityContext';
import { NotificationSettingsProvider } from './contexts/NotificationSettingsContext';
import { GuideProvider } from './contexts/GuideContext';
import { PremiumProvider } from './contexts/PremiumContext';
import { ThemeProvider } from './contexts/ThemeContext';
import ThemedStatusBar from './components/ThemedStatusBar';
import { parseBenefitUrl } from './utils/benefitCertify';

SplashScreen.preventAutoHideAsync();

async function fetchCommunityPostByIdForPush(postId) {
  const postIdStr = String(postId);
  const postRef = doc(firestore, 'posts', postIdStr);
  const postSnap = await getDoc(postRef);
  if (!postSnap.exists()) {
    return null;
  }
  const postData = postSnap.data();
  return {
    id: postSnap.id,
    ...postData,
    createdAt: postData.createdAt?.toDate?.() || postData.createdAt,
    updatedAt: postData.updatedAt?.toDate?.() || postData.updatedAt,
  };
}

// 안전한 폰트 설정 (Text.render 오버라이드 제거)
// Timestamp 처리는 각 컴포넌트에서 개별적으로 수행

export default function App() {
  const [isFirebaseInitialized, setIsFirebaseInitialized] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [fontsLoaded, setFontsLoaded] = useState(false);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [pendingDeepLinkEventId, setPendingDeepLinkEventId] = useState(null);
  const [pendingBenefit, setPendingBenefit] = useState(null); // 가게 QR: { placeType, placeId }
  const [forceUpdate, setForceUpdate] = useState({ required: false, storeUrl: null });
  const navigationRef = useRef(null);

  const extractEventIdFromUrl = useCallback((url) => {
    if (!url) return null;

    // iOS 네이티브 등록 스킴(com.runon.app), app.json 스킴(runon), 개발 스킴(exp+runon) 모두 허용
    const match = url.match(/^(?:com\.runon\.app|runon|exp\+runon):\/\/event\/([^/?#]+)/i);
    if (!match?.[1]) return null;

    return decodeURIComponent(match[1]);
  }, []);

  const handleIncomingUrl = useCallback((url) => {
    const eventId = extractEventIdFromUrl(url);
    if (eventId) {
      setPendingDeepLinkEventId(eventId);
    }
    const benefit = parseBenefitUrl(url);
    if (benefit) setPendingBenefit(benefit);
  }, [extractEventIdFromUrl]);

  // 가게 QR(runon://benefit/…)로 들어오면 로그인된 뒤 러닝 혜택 인증 화면을 연다
  const tryNavigateToBenefit = useCallback(() => {
    if (!pendingBenefit) return;
    const navigation = navigationRef.current;
    if (!navigation?.isReady?.()) return;
    if (!navigation.getRootState?.()?.routeNames?.includes('BenefitCertify')) return;
    navigation.navigate('BenefitCertify', pendingBenefit);
    setPendingBenefit(null);
  }, [pendingBenefit]);

  useEffect(() => {
    tryNavigateToBenefit();
  }, [tryNavigateToBenefit]);

  const tryNavigateToDeepLinkedEvent = useCallback(() => {
    if (!pendingDeepLinkEventId) return;

    const navigation = navigationRef.current;
    if (!navigation?.isReady?.()) return;

    const rootState = navigation.getRootState?.();
    const hasMainRoute = rootState?.routeNames?.includes('Main');
    if (!hasMainRoute) return;

    navigation.navigate('Main', {
      screen: 'MapTab',
      params: {
        targetEventId: pendingDeepLinkEventId,
        activeToggle: 'events',
      },
    });
    setPendingDeepLinkEventId(null);
  }, [pendingDeepLinkEventId]);

  useEffect(() => {
    initializeAppLogic();
  }, []);

  useEffect(() => {
    const subscription = Linking.addEventListener('url', ({ url }) => {
      handleIncomingUrl(url);
    });

    Linking.getInitialURL()
      .then((initialUrl) => {
        if (initialUrl) {
          handleIncomingUrl(initialUrl);
        }
      })
      .catch((error) => {
        console.warn('초기 딥링크 URL 확인 실패:', error);
      });

    return () => {
      subscription.remove();
    };
  }, [handleIncomingUrl]);

  useEffect(() => {
    tryNavigateToDeepLinkedEvent();
  }, [tryNavigateToDeepLinkedEvent]);

  useEffect(() => {
    pushNotificationService.setNavigationHandler(async (data) => {
      const navigation = navigationRef.current;
      if (!navigation?.isReady?.() || !data) {
        return;
      }

      const type = data.type;

      if (type === 'badge_sync') {
        return;
      }

      if ((type === 'like' || type === 'comment') && data.postId) {
        const post = await fetchCommunityPostByIdForPush(data.postId);
        if (post) {
          navigation.navigate('PostDetail', { post });
        }
        return;
      }

      if ((type === 'new_message' || type === 'message') && data.chatRoomId) {
        try {
          const chatRoomRef = doc(firestore, 'chatRooms', String(data.chatRoomId));
          const chatRoomSnap = await getDoc(chatRoomRef);
          const chatRoom = chatRoomSnap.exists()
            ? { id: chatRoomSnap.id, ...chatRoomSnap.data() }
            : { id: String(data.chatRoomId), title: '채팅방' };

          navigation.navigate('Chat', {
            chatRoom,
            returnToCommunity: true,
            fromPushNotification: true,
          });
          return;
        } catch (error) {
          console.warn('채팅방 조회 실패, 최소 정보로 이동 시도:', error);
          navigation.navigate('Chat', {
            chatRoom: { id: String(data.chatRoomId), title: '채팅방' },
            returnToCommunity: true,
            fromPushNotification: true,
          });
          return;
        }
      }

      if ((type === 'new_participant' || type === 'meeting_reminder') && (data.eventId || data.meetingId)) {
        navigation.navigate('EventDetail', { eventId: data.eventId || data.meetingId });
        return;
      }

      if (type === 'meeting_cancelled') {
        navigation.navigate('Main', { screen: 'HomeTab' });
        return;
      }
    });

    return () => {
      pushNotificationService.setNavigationHandler(null);
    };
  }, []);

  const initializeAppLogic = async () => {
    try {
      const networkStatus = await Network.getNetworkStateAsync();
      setIsOnline(networkStatus.isConnected);

      // 폰트 로딩 (에러 처리 추가)
      try {
        await Font.loadAsync({
          'Pretendard': require('./assets/fonts/Pretendard-Regular.otf'),
          'Pretendard-Medium': require('./assets/fonts/Pretendard-Medium.otf'),
          'Pretendard-Bold': require('./assets/fonts/Pretendard-Bold.otf'),
          'Pretendard-SemiBold': require('./assets/fonts/Pretendard-SemiBold.otf'),
          'Gold-Regular': require('./assets/fonts/Gold-Regular.ttf'),
          'Gold-Bold': require('./assets/fonts/Gold-Bold.ttf'),
        });
        console.log('✅ Pretendard 및 Gold 폰트 로딩 완료');
      } catch (fontError) {
        console.warn('⚠️ 폰트 로딩 실패, 기본 폰트 사용:', fontError);
      }
      setFontsLoaded(true);

      // 데모 모드 체크 (개발 환경에서만)
      // 개발환경에서 자동 데모모드 활성화 비활성화
      // if (__DEV__) {
      //   // 개발 환경에서 데모 모드 활성화
      //   setIsDemoMode(true);
      //   console.log('🎭 데모 모드 활성화');
      // }

      await initializeFirebase();

      // 강제 업데이트 체크 (실패해도 앱 진행 — fail-open)
      try {
        const updateResult = await checkForceUpdate();
        if (updateResult.required) {
          setForceUpdate({ required: true, storeUrl: updateResult.storeUrl });
        }
      } catch (updateError) {
        console.warn('강제 업데이트 체크 실패:', updateError);
      }

      // 스플래시 스크린 즉시 숨기기
      await SplashScreen.hideAsync();
      
    } catch (error) {
      console.warn('앱 초기화 중 에러 발생:', error);
      if (error.message.includes('font')) {
        console.error('❌ 폰트 로딩 실패:', error.message);
      }
      // 에러가 발생해도 스플래시 스크린 숨기기
      await SplashScreen.hideAsync();
    }
  };

  const initializeFirebase = async () => {
    try {
      // Firebase가 완전히 초기화될 때까지 대기 (자동 로그인을 위해 충분한 시간)
      await new Promise(resolve => setTimeout(resolve, 500));
      
      // Firebase 초기화 상태 확인 (자동 로그인 지원 확인)
      if (!firebaseService.isInitialized()) {
        console.warn('Firebase 초기화 미완료. 자동 로그인을 위해 재시도 중...');
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
      
      const auth = firebaseService.getAuth();
      if (!auth) {
        console.warn('Firebase Auth 객체가 없습니다. 자동 로그인 지원 불가');
        setIsFirebaseInitialized(false);
        return;
      }
      
      console.log('✅ Firebase 초기화 완료');
      setIsFirebaseInitialized(true);
    } catch (error) {
      console.warn('Firebase 초기화 실패:', error);
      // Firebase 초기화 실패해도 앱은 계속 실행 (크래시 방지)
      setIsFirebaseInitialized(true);
    }
  };

  if (!isOnline) {
    return (
      <>
        <StatusBar 
          barStyle="light-content" 
          backgroundColor="#000000" 
          translucent={false}
        />
        <View style={styles.offlineContainer}>
          <Text style={styles.offlineText}>인터넷 연결을 확인하세요.</Text>
        </View>
      </>
    );
  }

  // 폰트 로딩 실패 시에도 앱 실행 허용
  if (!fontsLoaded) {
    return (
      <>
        <StatusBar 
          barStyle="light-content" 
          backgroundColor="#000000" 
          translucent={false}
        />
        <View style={styles.offlineContainer}>
          <Text style={styles.offlineText}>앱 초기화 중...</Text>
        </View>
      </>
    );
  }

  return (
    <>
      <StatusBar 
        barStyle="light-content" 
        backgroundColor="#000000" 
        translucent={false}
      />
      <SafeAreaProvider>
        <NavigationContainer
          ref={navigationRef}
          onReady={() => {
            tryNavigateToDeepLinkedEvent();
            tryNavigateToBenefit();
            pushNotificationService.handleInitialNotificationResponse();
          }}
          onStateChange={() => {
            tryNavigateToDeepLinkedEvent();
            tryNavigateToBenefit();
          }}
        >
          <ThemeProvider>
            <ThemedStatusBar />
            <ForceUpdateModal
              visible={forceUpdate.required}
              storeUrl={forceUpdate.storeUrl}
            />
            <NetworkProvider>
              <AuthProvider isDemoMode={isDemoMode}>
                <PremiumProvider>
                  <NotificationSettingsProvider>
                    <EventProvider>
                      <CommunityProvider>
                        <GuideProvider>
                          <AppNavigator isDemoMode={isDemoMode} />
                        </GuideProvider>
                      </CommunityProvider>
                    </EventProvider>
                  </NotificationSettingsProvider>
                </PremiumProvider>
              </AuthProvider>
            </NetworkProvider>
          </ThemeProvider>
        </NavigationContainer>
      </SafeAreaProvider>
    </>
  );
}

const styles = StyleSheet.create({
  offlineContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#000000',
  },
  offlineText: {
    color: '#ffffff',
    fontSize: 16,
  },
});
