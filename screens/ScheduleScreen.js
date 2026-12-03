import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Alert,
  Modal,
  Animated,
  Platform,
  Keyboard,
  Share,
  Image,
  Dimensions,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets, SafeAreaView } from 'react-native-safe-area-context';
import { getTabBarSpace } from '../constants/layout';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import EmptyStateIcon from '../components/EmptyStateIcon';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Picker } from '@react-native-picker/picker';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { useAuth } from '../contexts/AuthContext';
import { useEvents } from '../contexts/EventContext';
import { useGuide } from '../contexts/GuideContext';
import { useTheme } from '../contexts/ThemeContext';
import firestoreService from '../services/firestoreService';
import evaluationService from '../services/evaluationService';
import RunningShareModal from '../components/RunningShareModal';
import RouteMapSnapshot from '../components/RouteMapSnapshot';
import runOnRunningService from '../services/runOnRunningService';
import ENV from '../config/environment';
import storageService from '../services/storageService';
import * as ImagePicker from 'expo-image-picker';
import { getFirestore, doc, getDoc } from 'firebase/firestore';
import * as Location from 'expo-location';
import * as Clipboard from 'expo-clipboard';
import { recordMeetingLocation } from '../services/userActivityService';
import kakaoPlacesService from '../services/kakaoPlacesService';
import { getAppleFitnessService } from '../services/getAppleFitnessService';
import healthConnectService from '../services/healthConnectService';
import runningStatsService from '../services/runningStatsService';
import { buildPeriodStats, PERIOD_WEEK, formatKm } from '../utils/runningStats';
import {
  EXTERNAL_FITNESS_SOURCE,
  isRunOnWorkoutSource,
  mergeRunningWorkouts,
} from '../utils/runningWorkouts';
import { parseEventStart, getUpcomingEvents, formatDdayLabel } from '../utils/eventDateTime';
import {
  formatMyEventDate,
  formatMyEventWhen,
  sortEventsByStartAsc,
  sortEventsByStartDesc,
  getEventParticipantCount,
} from '../utils/myEventList';

const EXTERNAL_FITNESS_LABEL = EXTERNAL_FITNESS_SOURCE.label;

const firestore = getFirestore();


const FEED_META_STORAGE_KEY = 'runon_running_feed_meta_v1';
const FEED_PAGE_SIZE = 8;
const ROUTE_FETCH_STEP = 8;
const EFFORT_COLORS = [
  '#4A4A4F',
  '#1B8FF7',
  '#22A6F2',
  '#2CB7E9',
  '#37C8DC',
  '#46D8C7',
  '#64E3A8',
  '#9AE66D',
  '#FFD34D',
  '#FF9E3D',
  '#FF5A5F',
];

// ─── 러닝피드 더미 데이터 (개발 검증용) ──────────────────────────────────
// __DEV__ 빌드에서만 피드에 주입됨. 프로덕션(Play 릴리스)에는 절대 포함되지 않음.
// 끄려면 ENABLE_DUMMY_FEED를 false로.
const ENABLE_DUMMY_FEED = __DEV__;

const makeDummyRoute = (lat, lng) => {
  const points = [];
  for (let i = 0; i < 26; i += 1) {
    const t = (i / 26) * Math.PI * 2;
    points.push({
      latitude: lat + Math.sin(t) * 0.0045 + i * 0.00010,
      longitude: lng + Math.cos(t) * 0.0060 + i * 0.00009,
    });
  }
  return points;
};

const buildDummyFeedWorkouts = () => {
  const now = Date.now();
  return [
    {
      id: 'dummy-feed-1',
      sourceLabel: 'RunOn',
      sourceType: 'runon_local',
      startTime: new Date(now - 2 * 60 * 60 * 1000).toISOString(),
      distance: '5.20km',
      pace: '5:28/km',
      duration: '28:35',
      calories: 342,
      routeCoordinates: makeDummyRoute(37.5285, 126.9325),
    },
    {
      id: 'dummy-feed-2',
      sourceLabel: EXTERNAL_FITNESS_LABEL,
      sourceType: EXTERNAL_FITNESS_SOURCE.type,
      startTime: new Date(now - 26 * 60 * 60 * 1000).toISOString(),
      distance: '10.05km',
      pace: '6:02/km',
      duration: '1:00:42',
      calories: 712,
      routeCoordinates: makeDummyRoute(37.5102, 127.0985),
    },
    {
      id: 'dummy-feed-3',
      sourceLabel: 'RunOn',
      sourceType: 'runon_local',
      startTime: new Date(now - 3 * 24 * 60 * 60 * 1000).toISOString(),
      distance: '3.00km',
      pace: '5:50/km',
      duration: '17:30',
      calories: 198,
      routeCoordinates: makeDummyRoute(37.5663, 126.9779),
    },
  ];
};

const ScheduleScreen = ({ navigation, route }) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const ts = useMemo(() => createTabStyles(colors, isDark), [colors, isDark]);
  const isFocused = useIsFocused();
  const authContext = useAuth();
  const { user } = authContext || {};
  const [userProfile, setUserProfile] = useState(null);
  const { guideStates, currentGuide, setCurrentGuide, currentStep, setCurrentStep, startGuide, nextStep, completeGuide, exitGuide, resetGuide } = useGuide();
  const { 
    userCreatedEvents, 
    userJoinedEvents, 
    endedEvents, 
    addEvent, 
    updateEvent, 
    deleteEvent, 
    joinEvent, 
    addMeetingNotification, 
    hasRatingNotification, 
    hasRatingNotificationForEvent, 
    hasRatingNotificationForEndedEventsOption,
    createRatingNotificationForEvent, 
    handleEndedEventsOptionClick,
    handleEndedEventCardClick,
    hasMeetingNotification,
    clearMeetingNotificationBadge
  } = useEvents();

  const insets = useSafeAreaInsets();
  // 떠 있는 탭바에 마지막 콘텐츠가 가리지 않도록 띄울 높이
  const tabBarSpace = getTabBarSpace(insets);
  // route 파라미터에서 화면 표시 여부 확인
  const showEndedEventsFromRoute = route?.params?.showEndedEvents;
  const showMyCreatedFromRoute = route?.params?.showMyCreated;
  const showMyJoinedFromRoute = route?.params?.showMyJoined;

  // 탭이 포커스될 때마다 "같이 달리기"로 시작 (모임 만들기 중이 아닐 때만).
  // 목록 탭(참여 중/내가 만든/종료)은 그대로 둔다 — 모임 상세에서 돌아왔을 때 보던 탭이 유지된다.
  useFocusEffect(
    React.useCallback(() => {
      if (!showCreateFlow) {
        setMainMode('group');

        // 러닝매너 작성 모달창 표시 확인
        checkRunningMannerNotification();
      }
    }, [showCreateFlow])
  );

  useEffect(() => {
    const targetTab = showEndedEventsFromRoute ? 'ended'
      : showMyCreatedFromRoute ? 'created'
        : showMyJoinedFromRoute ? 'joined'
          : null;
    if (!targetTab) return;

    setMainMode('group');
    setListTab(targetTab);
    // 탭을 다시 눌렀을 때 또 바뀌지 않도록 파라미터는 바로 비운다
    navigation.setParams({ showEndedEvents: undefined, showMyCreated: undefined, showMyJoined: undefined });
  }, [showEndedEventsFromRoute, showMyCreatedFromRoute, showMyJoinedFromRoute, navigation]);

  const [showCreateFlow, setShowCreateFlow] = useState(false);
  // 모임 생성 플로우 동안에는 하단 탭바를 숨긴다 (PillTabBar가 display: 'none'을 보고 숨는다).
  // iOS는 탭바를 둔 채 버튼을 위로 올리지만, Android는 기존처럼 숨겨서 하단 버튼이 화면 끝에 붙는다.
  useEffect(() => {
    navigation.setOptions({ tabBarStyle: showCreateFlow ? { display: 'none' } : undefined });
  }, [showCreateFlow, navigation]);

  // 홈 바로가기 '모임 만들기'로 들어온 경우 곧바로 생성 흐름을 연다.
  // 탭을 다시 눌렀을 때 또 열리지 않도록 파라미터는 바로 비운다.
  const openCreateFlowFromRoute = route?.params?.openCreateFlow;
  useEffect(() => {
    if (!openCreateFlowFromRoute) return;
    setEditingEvent(null);
    setShowCreateFlow(true);
    navigation.setParams({ openCreateFlow: undefined });
  }, [openCreateFlowFromRoute, navigation]);
  const [mainMode, setMainMode] = useState('group'); // 'group' | 'feed'
  const toggleAnim = useRef(new Animated.Value(0)).current; // 0: group, 1: feed
  const [toggleTrackWidth, setToggleTrackWidth] = useState(0);

  // 모드 토글 슬라이딩 애니메이션 (같이 달리기 ↔ 러닝 피드)
  useEffect(() => {
    Animated.spring(toggleAnim, {
      toValue: mainMode === 'feed' ? 1 : 0,
      useNativeDriver: true,
      friction: 9,
      tension: 80,
    }).start();
  }, [mainMode, toggleAnim]);
  // 내 모임 목록 탭: 'joined'(참여 중) | 'created'(내가 만든) | 'ended'(종료)
  const [listTab, setListTab] = useState('joined');
  const [editingEvent, setEditingEvent] = useState(null);
  const [showLocationDetail, setShowLocationDetail] = useState(false);
  
  
  // 러닝매너 작성 모달창 상태
  const [showRunningMannerModal, setShowRunningMannerModal] = useState(false);
  const [runningMannerEvent, setRunningMannerEvent] = useState(null);

  // 러닝 피드 상태
  const [feedWorkouts, setFeedWorkouts] = useState([]);
  const [isFeedLoading, setIsFeedLoading] = useState(false);
  const [feedErrorCode, setFeedErrorCode] = useState('');
  const [showFeedShareModal, setShowFeedShareModal] = useState(false);
  const [selectedFeedWorkout, setSelectedFeedWorkout] = useState(null);
  const [feedVisibleCount, setFeedVisibleCount] = useState(FEED_PAGE_SIZE);
  const [feedRouteFetchLimit, setFeedRouteFetchLimit] = useState(10);
  const [feedMetaMap, setFeedMetaMap] = useState({});
  const [memoDraftMap, setMemoDraftMap] = useState({});
  const [expandedEffortWorkoutId, setExpandedEffortWorkoutId] = useState(null);
  const [expandedMemoWorkoutId, setExpandedMemoWorkoutId] = useState(null);
  
  // 가이드 타겟 refs
  
  

  const handleCreateEvent = () => {
    setEditingEvent(null);
    setShowCreateFlow(true);
  };

  const formatDateToEventDate = (date) => {
    const year = date.getFullYear();
    const month = `${date.getMonth() + 1}`.padStart(2, '0');
    const day = `${date.getDate()}`.padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const formatDateToEventTime = (date) => {
    const hour = date.getHours();
    const minute = `${date.getMinutes()}`.padStart(2, '0');
    const period = hour >= 12 ? '오후' : '오전';
    const hour12 = hour % 12 || 12;
    return `${period} ${hour12}:${minute}`;
  };

  const handleFeedSharePress = (workout) => {
    setSelectedFeedWorkout(workout);
    setShowFeedShareModal(true);
  };

  const handleFeedShareClose = () => {
    setShowFeedShareModal(false);
    setSelectedFeedWorkout(null);
  };

  const persistFeedMeta = useCallback(async (nextMeta) => {
    try {
      await AsyncStorage.setItem(FEED_META_STORAGE_KEY, JSON.stringify(nextMeta));
    } catch (error) {
      console.error('러닝피드 메타 저장 실패:', error);
    }
  }, []);

  useEffect(() => {
    const loadFeedMeta = async () => {
      try {
        const raw = await AsyncStorage.getItem(FEED_META_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          setFeedMetaMap(parsed);
        }
      } catch (error) {
        console.error('러닝피드 메타 로드 실패:', error);
      }
    };
    loadFeedMeta();
  }, []);

  const updateFeedMeta = useCallback((workoutId, patchOrUpdater) => {
    if (!workoutId) return;
    setFeedMetaMap((prev) => {
      const current = prev?.[workoutId] || {};
      const nextEntry = typeof patchOrUpdater === 'function'
        ? patchOrUpdater(current)
        : { ...current, ...patchOrUpdater };
      const next = { ...prev, [workoutId]: nextEntry };
      persistFeedMeta(next);
      return next;
    });
  }, [persistFeedMeta]);

  // RunOn으로 측정한 기록 삭제 (카드의 ⋯ 버튼과 길게 누르기가 함께 쓴다)
  const confirmDeleteWorkout = (workout) => {
    Alert.alert(
      '러닝 기록 삭제',
      'RunOn 측정 기록을 삭제하시겠어요?',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '삭제',
          style: 'destructive',
          onPress: async () => {
            try {
              await runOnRunningService.deleteRecord(workout.id);
              setFeedMetaMap((prev) => {
                const next = { ...prev };
                delete next[workout.id];
                persistFeedMeta(next);
                return next;
              });
              setMemoDraftMap((prev) => {
                const next = { ...prev };
                delete next[workout.id];
                return next;
              });
              await loadRunningFeed();
            } catch (error) {
              Alert.alert('오류', '기록 삭제에 실패했습니다.');
            }
          },
        },
      ]
    );
  };

  // 이번 주(월~일) 거리·횟수: 홈·러닝 통계와 같은 기록, 같은 집계
  const [weekSummary, setWeekSummary] = useState({ totalDistanceMeters: 0, runCount: 0 });
  useEffect(() => {
    if (mainMode !== 'feed' || !isFocused) return undefined;

    let cancelled = false;
    runningStatsService
      .loadAllWorkouts()
      .then(({ workouts }) => {
        if (cancelled) return;
        setWeekSummary(buildPeriodStats(workouts, { period: PERIOD_WEEK, anchorDate: new Date() }).summary);
      })
      .catch((error) => console.warn('주간 러닝 요약 조회 실패:', error?.message || error));

    return () => {
      cancelled = true;
    };
  }, [mainMode, isFocused, feedWorkouts.length]);

  const handleFeedLikePress = (workout) => {
    if (!workout?.id) return;
    setExpandedEffortWorkoutId((prev) => (prev === workout.id ? null : workout.id));
  };

  const handleEffortSelect = (workoutId, effortLevel) => {
    if (!workoutId) return;
    updateFeedMeta(workoutId, { effortLevel });
  };

  const handleFeedMemoPress = (workout) => {
    if (!workout?.id) return;
    const workoutId = workout.id;
    const savedMemo = feedMetaMap?.[workoutId]?.memo || '';
    setMemoDraftMap((prev) => ({
      ...prev,
      [workoutId]: prev?.[workoutId] ?? savedMemo,
    }));
    setExpandedMemoWorkoutId((prev) => (prev === workoutId ? null : workoutId));
  };

  const handleMemoDraftChange = (workoutId, value) => {
    setMemoDraftMap((prev) => ({ ...prev, [workoutId]: value }));
  };

  const handleFeedMemoSave = (workoutId) => {
    if (!workoutId) return;
    const memoText = `${memoDraftMap?.[workoutId] || ''}`.trim();
    updateFeedMeta(workoutId, { memo: memoText });
    Alert.alert('저장 완료', '메모가 저장되었습니다.');
  };

  // 스크롤로 페이지가 늘어나도(feedRouteFetchLimit 증가) 처음부터 전체를
  // 다시 불러오지 않도록, loadRunningFeed는 ref로 최신 routeFetchLimit만
  // 참조한다 (의존성 배열에서 제외).
  const feedRouteFetchLimitRef = useRef(feedRouteFetchLimit);
  useEffect(() => {
    feedRouteFetchLimitRef.current = feedRouteFetchLimit;
  }, [feedRouteFetchLimit]);

  const isLoadingMoreFeedRoutesRef = useRef(false);

  const loadRunningFeed = useCallback(async () => {
    if (mainMode !== 'feed' || showCreateFlow) {
      return;
    }

    setIsFeedLoading(true);
    setFeedErrorCode('');

    try {
      const runOnWorkouts = await runOnRunningService.getRecentRunningWorkouts(0);

      let externalWorkouts = [];
      let externalErrorCode = '';
      const appleFitnessService = getAppleFitnessService();
      if (Platform.OS === 'ios' && appleFitnessService?.getRecentRunningWorkouts) {
        try {
          externalWorkouts = await appleFitnessService.getRecentRunningWorkouts(0, {
            includeRoutes: true,
            routeFetchLimit: feedRouteFetchLimitRef.current,
            cacheTtlMs: 90000,
          });
        } catch (error) {
          externalErrorCode = error?.code || 'UNKNOWN';
        }
      } else if (Platform.OS === 'android') {
        try {
          externalWorkouts = await healthConnectService.getRecentRunningWorkouts(0, {
            includeRoutes: true,
            routeFetchLimit: feedRouteFetchLimitRef.current,
          });
        } catch (error) {
          externalErrorCode = error?.code || 'UNKNOWN';
        }
      }

      // 동일 세션(시간대) 데이터는 RunOn 로컬 기록을 우선한다.
      let merged = mergeRunningWorkouts(runOnWorkouts, externalWorkouts);

      // 개발 검증용 더미 데이터 주입 (프로덕션 제외)
      if (ENABLE_DUMMY_FEED) {
        merged = [...merged, ...buildDummyFeedWorkouts()]
          .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());
      }

      setFeedWorkouts(merged);
      setFeedErrorCode(merged.length === 0 ? externalErrorCode : '');
    } catch (error) {
      const code = error?.code || 'UNKNOWN';
      // 개발 모드에서는 에러 시에도 더미 데이터로 화면 검증 가능하게
      if (ENABLE_DUMMY_FEED) {
        setFeedWorkouts(buildDummyFeedWorkouts());
        setFeedErrorCode('');
      } else {
        setFeedErrorCode(code);
        setFeedWorkouts([]);
      }
    } finally {
      setIsFeedLoading(false);
    }
  }, [mainMode, showCreateFlow]);

  useEffect(() => {
    loadRunningFeed();
  }, [loadRunningFeed]);

  useEffect(() => {
    setFeedVisibleCount((prev) => {
      if (feedWorkouts.length === 0) return FEED_PAGE_SIZE;
      return Math.min(Math.max(prev, FEED_PAGE_SIZE), feedWorkouts.length);
    });
  }, [feedWorkouts.length]);

  // 스크롤로 다음 페이지가 보일 때 이미 불러온 기록은 그대로 두고
  // 아직 경로(route)가 없는 "다음 구간"의 GPS 경로만 추가로 불러온다.
  // (전체 목록을 처음부터 다시 불러오면 화면이 스피너로 전환되면서
  //  이미 그려진 지도들이 한꺼번에 재생성돼 메모리 급증 → 앱 종료로 이어진다)
  const loadMoreFeedRoutes = useCallback(async (nextRouteLimit) => {
    if (mainMode !== 'feed' || isLoadingMoreFeedRoutesRef.current) return;
    isLoadingMoreFeedRoutesRef.current = true;
    try {
      let externalWorkouts = [];
      const appleFitnessService = getAppleFitnessService();
      if (Platform.OS === 'ios' && appleFitnessService?.getRecentRunningWorkouts) {
        externalWorkouts = await appleFitnessService.getRecentRunningWorkouts(0, {
          includeRoutes: true,
          routeFetchLimit: nextRouteLimit,
          cacheTtlMs: 90000,
        });
      } else if (Platform.OS === 'android') {
        externalWorkouts = await healthConnectService.getRecentRunningWorkouts(0, {
          includeRoutes: true,
          routeFetchLimit: nextRouteLimit,
        });
      }
      const routeById = new Map((externalWorkouts || []).map((w) => [w.id, w.routeCoordinates]));
      setFeedWorkouts((prev) => prev.map((workout) => {
        if (Array.isArray(workout.routeCoordinates) && workout.routeCoordinates.length > 0) {
          return workout;
        }
        const routeCoordinates = routeById.get(workout.id);
        return Array.isArray(routeCoordinates) && routeCoordinates.length > 0
          ? { ...workout, routeCoordinates }
          : workout;
      }));
    } catch (error) {
      // 추가 경로 로딩 실패는 조용히 무시 — 이미 보이는 기록에는 영향 없음
    } finally {
      isLoadingMoreFeedRoutesRef.current = false;
    }
  }, [mainMode]);

  const handleFeedScroll = useCallback((event) => {
    if (mainMode !== 'feed' || isFeedLoading) return;
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent || {};
    const currentOffsetY = contentOffset?.y || 0;
    const contentHeight = contentSize?.height || 0;
    const layoutHeight = layoutMeasurement?.height || 0;
    const nearBottom = currentOffsetY + layoutHeight >= contentHeight - 240;
    if (!nearBottom) return;

    setFeedVisibleCount((prev) => Math.min(prev + FEED_PAGE_SIZE, feedWorkouts.length));

    // setState 업데이터 안에서 비동기 fetch를 직접 트리거하지 않도록,
    // 최신 routeFetchLimit는 ref로 읽고 다음 값 계산 후 별도로 반영한다.
    const desired = Math.min(feedWorkouts.length, feedVisibleCount + FEED_PAGE_SIZE);
    const currentRouteLimit = feedRouteFetchLimitRef.current;
    if (desired > currentRouteLimit) {
      const nextRouteLimit = Math.min(currentRouteLimit + ROUTE_FETCH_STEP, feedWorkouts.length);
      if (nextRouteLimit > currentRouteLimit) {
        feedRouteFetchLimitRef.current = nextRouteLimit;
        setFeedRouteFetchLimit(nextRouteLimit);
        loadMoreFeedRoutes(nextRouteLimit);
      }
    }
  }, [mainMode, isFeedLoading, feedWorkouts.length, feedVisibleCount, loadMoreFeedRoutes]);

  // 러닝매너 작성 모달창 표시 함수
  const showRunningMannerNotification = (event) => {
    setRunningMannerEvent(event);
    setShowRunningMannerModal(true);
  };

  // 러닝매너 작성 모달창 닫기 함수
  const hideRunningMannerModal = async () => {
    if (runningMannerEvent && user?.uid) {
      // 알림 표시 여부 저장
      await markNotificationAsShown(runningMannerEvent.id, user.uid);
    }
    setShowRunningMannerModal(false);
    setRunningMannerEvent(null);
  };

  // 로컬 스토리지에서 알림 표시 여부 확인
  const getNotificationShownKey = (eventId, userId) => {
    return `running_manner_notification_shown_${eventId}_${userId}`;
  };

  // 알림 표시 여부 저장
  const markNotificationAsShown = async (eventId, userId) => {
    try {
      const key = getNotificationShownKey(eventId, userId);
      await AsyncStorage.setItem(key, 'true');
    } catch (error) {
      console.error('알림 표시 여부 저장 실패:', error);
    }
  };

  // 알림 표시 여부 확인
  const isNotificationShown = async (eventId, userId) => {
    try {
      const key = getNotificationShownKey(eventId, userId);
      const shown = await AsyncStorage.getItem(key);
      return shown === 'true';
    } catch (error) {
      console.error('알림 표시 여부 확인 실패:', error);
      return false;
    }
  };

  // 러닝매너 작성 모달창 표시 확인 함수
  const checkRunningMannerNotification = async () => {
    if (!user?.uid) return;
    
    try {
      // 종료된 모임 중에서 러닝매너를 작성하지 않은 모임 찾기
      const endedEventsList = endedEvents || [];
      const eventsNeedingReview = [];
      
      for (const event of endedEventsList) {
        // 현재 사용자가 참여한 모임인지 확인
        const isParticipant = event.participants?.includes(user.uid) || 
                             event.createdBy === user.uid ||
                             event.organizerId === user.uid;
        
        if (isParticipant) {
          // 러닝매너 작성 완료 여부 확인
          const isCompleted = await evaluationService.isEvaluationCompleted(event.id, user.uid);
          if (!isCompleted) {
            // 알림 표시 여부 확인
            const notificationShown = await isNotificationShown(event.id, user.uid);
            if (!notificationShown) {
              eventsNeedingReview.push(event);
            }
          }
        }
      }
      
      // 러닝매너를 작성해야 하는 모임이 있으면 첫 번째 모임에 대해 모달창 표시
      if (eventsNeedingReview.length > 0) {
        const eventToShow = eventsNeedingReview[0];
        showRunningMannerNotification(eventToShow);
      }
    } catch (error) {
      console.error('러닝매너 작성 모달창 확인 중 오류:', error);
    }
  };

  // 러닝매너 작성하기 버튼 클릭 (ScheduleCard의 handleEvaluationPress 로직 재사용)
  const handleRunningMannerWrite = async () => {
    if (!runningMannerEvent) return;
    
    try {
      // ScheduleCard의 handleEvaluationPress와 동일한 로직 사용
      const hostName = runningMannerEvent.organizer || '알 수 없음';
      const currentParticipants = Array.isArray(runningMannerEvent.participants) ? runningMannerEvent.participants.length : (runningMannerEvent.participants || 1);
      
      const isCurrentUserHost = user && (
        user.displayName === hostName || 
        user.email?.split('@')[0] === hostName ||
        hostName === '나'
      );
      
      const hostParticipant = isCurrentUserHost ? {
        id: user.uid, // 실제 사용자 ID 사용
        name: user.displayName || user.email?.split('@')[0] || '나',
        profileImage: user.photoURL || null,
        isHost: true,
        role: 'host',
        bio: user.bio || '새벽 러닝의 매력을 알려드리는 코치입니다!'
      } : {
        id: runningMannerEvent.organizerId, // 실제 호스트 ID 사용
        name: hostName,
        profileImage: null,
        isHost: true,
        role: 'host',
        bio: '새벽 러닝의 매력을 알려드리는 코치입니다!'
      };

      // 실제 참여자 목록 생성 (EventDetailScreen과 동일한 로직)
      let participantsList = [];
      if (runningMannerEvent.participants && Array.isArray(runningMannerEvent.participants)) {
        participantsList = await Promise.all(
          runningMannerEvent.participants.map(async (participantId, index) => {
            try {
              // Firestore에서 참여자 프로필 정보 가져오기
              const userProfile = await firestoreService.getUserProfile(participantId);
              
              const isHost = runningMannerEvent.organizerId === participantId;
              const hostName = runningMannerEvent.organizer || '알 수 없음';
              
              // file:// 로컬 경로는 타 사용자 기기에서 열 수 없어 제외
              const imageCandidates = [
                userProfile?.photoURL,
                userProfile?.profileImage,
                userProfile?.profile?.profileImage
              ];
              const profileImage = imageCandidates.find(
                (url) => typeof url === 'string' && url.startsWith('http')
              ) || null;
              
              return {
                id: participantId, // 실제 사용자 ID 사용
                name: isHost ? hostName : (userProfile?.profile?.nickname || userProfile?.displayName),
                profileImage: profileImage,
                isHost: isHost,
                level: userProfile?.profile?.level || '초급',
                mannerScore: userProfile?.profile?.mannerScore || 5.0,
                totalParticipated: userProfile?.profile?.totalParticipated || 0,
                thisMonth: userProfile?.profile?.thisMonth || 0,
                hostedEvents: userProfile?.profile?.hostedEvents || 0,
                joinDate: runningMannerEvent.createdAt ? new Date(runningMannerEvent.createdAt).toLocaleDateString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit' }).replace(/\./g, '.') : '날짜 없음',
                bio: userProfile?.profile?.bio || '자기소개를 입력해주세요.',
                runningProfile: userProfile?.profile || null,
                age: userProfile?.profile?.age || null,
                gender: userProfile?.gender || userProfile?.profile?.gender || null,
                userId: participantId
              };
            } catch (error) {
              return {
                id: participantId, // 실제 사용자 ID 사용
                name: null,
                profileImage: null,
                isHost: runningMannerEvent.organizerId === participantId,
                level: '초급',
                mannerScore: 5.0,
                totalParticipated: 0,
                thisMonth: 0,
                hostedEvents: 0,
                joinDate: '날짜 없음',
                bio: '자기소개를 입력해주세요.',
                runningProfile: null,
                age: null,
                gender: null,
                userId: participantId
              };
            }
          })
        );
      }
      
      // 실제 모임 참여자 데이터 사용
      const actualParticipants = participantsList.length > 0 
        ? participantsList 
        : [hostParticipant]; // 참여자 데이터가 없으면 호스트만
      
      // Date 객체를 문자열로 변환하여 직렬화 가능하게 만듦
      const serializableEvent = {
        ...runningMannerEvent,
        date: runningMannerEvent.date ? (typeof runningMannerEvent.date.toISOString === 'function' ? runningMannerEvent.date.toISOString() : runningMannerEvent.date) : null,
        createdAt: runningMannerEvent.createdAt ? (typeof runningMannerEvent.createdAt.toISOString === 'function' ? runningMannerEvent.createdAt.toISOString() : runningMannerEvent.createdAt) : null,
        updatedAt: runningMannerEvent.updatedAt ? (typeof runningMannerEvent.updatedAt.toISOString === 'function' ? runningMannerEvent.updatedAt.toISOString() : runningMannerEvent.updatedAt) : null
      };
      
      // 알림 표시 여부 저장
      if (user?.uid) {
        await markNotificationAsShown(runningMannerEvent.id, user.uid);
      }
      
      // 모달창 닫기
      hideRunningMannerModal();
      
      // 러닝매너 작성 화면으로 이동
      navigation.navigate('RunningMeetingReview', { 
        event: serializableEvent, 
        participants: actualParticipants
      });
    } catch (error) {
      Alert.alert('오류', '참여자 정보를 불러오는 중 오류가 발생했습니다.');
    }
  };

  const handleEditEvent = (event) => {
    setEditingEvent(event);
    setShowCreateFlow(true);
  };

  const handleEventCreated = async (newEvent) => {
    // localImageUri: 기기에서 새로 고른 모임 사진. 문서에는 넣지 않고, 올린 뒤 주소(imageUrl)만 저장한다.
    const { localImageUri, ...eventData } = newEvent;

    // 사진을 올리고 주소를 돌려준다. 실패하면 null
    const uploadPhoto = async (eventId) => {
      const result = await storageService.uploadEventPhoto(eventId, localImageUri);
      return result.success ? result.url : null;
    };

    if (editingEvent && editingEvent.id) {
      // 수정 모드
      let imageUrl = null;
      if (localImageUri) {
        imageUrl = await uploadPhoto(editingEvent.id);
        if (!imageUrl) {
          Alert.alert('사진을 올리지 못했어요', '다른 내용은 저장했어요. 잠시 후 모임 수정에서 사진을 다시 넣어주세요.');
        }
      }
      updateEvent(editingEvent.id, imageUrl ? { ...eventData, imageUrl } : eventData);
      setShowCreateFlow(false);
      setEditingEvent(null);
    } else {
      // 새 모임 생성
      let createdEvent = null;
      try {
        createdEvent = await addEvent(eventData);
      } catch (error) {
        console.error('모임 생성 실패:', error);
      }
      if (!createdEvent?.id) {
        Alert.alert('모임을 만들지 못했어요', '네트워크 상태를 확인하고 다시 시도해주세요.');
        return;
      }

      // 사진은 모임 문서가 생긴 뒤에 올릴 수 있다 (저장 규칙: 주최자만 업로드)
      let photoFailed = false;
      if (localImageUri) {
        const imageUrl = await uploadPhoto(createdEvent.id);
        if (imageUrl) {
          await updateEvent(createdEvent.id, { imageUrl });
        } else {
          photoFailed = true;
        }
      }

      setShowCreateFlow(false);
      setEditingEvent(null);

      if (photoFailed) {
        Alert.alert(
          '모임은 만들었지만 사진을 올리지 못했어요',
          `"${newEvent.title}" 모임이 생성되었습니다.\n\n내가 만든 모임에서 수정을 눌러 사진을 다시 넣어주세요.`
        );
        return;
      }

      // 새 모임 생성 완료 알림
      Alert.alert(
        '모임 생성 완료! 🎉',
        `"${newEvent.title}" 모임이 성공적으로 생성되었습니다.\n\n채팅방을 확인해보세요!`,
        [
          { text: '나중에' },
          { 
            text: '채팅방 보기', 
            onPress: () => {
              if (createdEvent?.chatRoomId) {
                const chatRoom = { id: createdEvent.chatRoomId, title: `${newEvent.title} 🏃‍♀️` };
                navigation.navigate('Chat', { chatRoom });
              } else {
                navigation.navigate('CommunityTab', { activeTab: '채팅' });
              }
            }
          }
        ]
      );
    }
  };

  const handleCloseCreateFlow = () => {
    setShowCreateFlow(false);
    setEditingEvent(null);
  };

  const handleEndedEventLongPressDelete = (event) => {
    if (!event?.id || !user?.uid) return;
    const isOrganizer = event.organizerId === user.uid || event.isCreatedByUser === true;
    if (!isOrganizer) {
      Alert.alert('안내', '주최자만 모임을 삭제할 수 있습니다.');
      return;
    }
    handleDeleteEvent(event.id);
  };

  const handleDeleteEvent = (eventId) => {
    Alert.alert(
      '모임 삭제',
      '이 모임을 삭제하시겠습니까?\n\n⚠️ 모임을 삭제하면 관련된 채팅방도 함께 삭제됩니다.',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '삭제',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteEvent(eventId);
              
              Alert.alert(
                '삭제 완료',
                '모임과 관련 채팅방이 삭제되었습니다.',
                [{ text: '확인' }]
              );
            } catch (error) {
              console.error('모임 삭제 실패:', error);
              Alert.alert(
                '삭제 실패',
                '모임 삭제 중 오류가 발생했습니다.',
                [{ text: '확인' }]
              );
            }
          },
        },
      ]
    );
  };

  // 내 모임 목록 (종료된 모임은 '종료' 탭에만)
  const joinedList = useMemo(
    () => sortEventsByStartAsc((userJoinedEvents || []).filter((event) => event.status !== 'ended')),
    [userJoinedEvents]
  );
  const createdList = useMemo(
    () => sortEventsByStartAsc((userCreatedEvents || []).filter((event) => event.status !== 'ended')),
    [userCreatedEvents]
  );
  const endedList = useMemo(
    () => sortEventsByStartDesc((endedEvents || []).filter((event) =>
      // 내가 만들었거나 참여한 모임만
      event.organizerId === user?.uid ||
      (Array.isArray(event.participants) && event.participants.includes(user?.uid))
    )),
    [endedEvents, user?.uid]
  );

  // 다가오는 내 모임: 만든 모임과 참여한 모임을 합쳐 가장 먼저 시작하는 1개
  const nextUpcoming = useMemo(
    () => getUpcomingEvents([...createdList, ...joinedList])[0] || null,
    [createdList, joinedList]
  );

  // 탭에 들어오면 그 탭의 알림 점을 지운다
  useEffect(() => {
    if (!isFocused || showCreateFlow || mainMode !== 'group') return;
    if (listTab === 'joined' && hasMeetingNotification) {
      clearMeetingNotificationBadge();
    }
  }, [isFocused, showCreateFlow, mainMode, listTab, hasMeetingNotification]);

  useEffect(() => {
    if (!isFocused || showCreateFlow || mainMode !== 'group') return;
    if (listTab === 'ended') {
      handleEndedEventsOptionClick();
    }
  }, [isFocused, showCreateFlow, mainMode, listTab]);

  const handleEventPress = (event, currentScreen) => {
    // 종료된 모임 카드 클릭 시 알림 처리
    if (currentScreen === 'endedEvents') {
      handleEndedEventCardClick(event.id);
    }
    
    // 내가 만든 모임 카드 클릭 시 6단계 가이드는 EventDetailScreen에서 처리
    // if (currentScreen === 'myCreated' && onMeetingCardClick) {
    //   onMeetingCardClick();
    // }
    
                // 내가 참여한 모임 카드 클릭 시 개별 읽음 처리 제거 (전체 알림표시만 사용)
            if (currentScreen === 'myJoined') {
            }
    
    // 내가 만든 모임인지 확인 (event.isCreatedByUser 필드 사용)
    const isCreatedByMe = event.isCreatedByUser || false;
    
    
    // Date 객체를 문자열로 변환하여 직렬화 문제 해결
    const serializedEvent = {
      ...event,
      createdAt: event.createdAt && typeof event.createdAt.toISOString === 'function' ? event.createdAt.toISOString() : event.createdAt,
      date: event.date && typeof event.date.toISOString === 'function' ? event.date.toISOString() : event.date,
      updatedAt: event.updatedAt && typeof event.updatedAt.toISOString === 'function' ? event.updatedAt.toISOString() : event.updatedAt
    };
    
    navigation.navigate('EventDetail', { 
      event: serializedEvent, 
      isJoined: userJoinedEvents.some(e => e.id === event.id), 
      currentScreen,
      isCreatedByMe
    });
  };



  const handleJoinEvent = (eventId) => {
    // 모임 참여 처리 (채팅방 자동 입장 포함)
    joinEvent(eventId);
    Alert.alert(
      '참여 완료', 
      '모임에 참여했습니다!\n채팅방에도 자동으로 입장되었습니다.',
      [
        { text: '확인' }
      ]
    );
  };

  const handleLeaveEvent = (eventId) => {
    Alert.alert('나가기 완료', '모임에서 나갔습니다.');
  };

  const handleParticipantPress = (participant) => {
    // ParticipantScreen으로 네비게이션
    navigation.navigate('Participant', { participant });
  };





  // 모임 생성 플로우 화면
  if (showCreateFlow) {
    return (
      <RunningEventCreationFlow
        onEventCreated={handleEventCreated}
        onClose={handleCloseCreateFlow}
        editingEvent={editingEvent}
      />
    );
  }

  const listTabs = [
    { key: 'joined', label: '참여 중', count: joinedList.length, hasDot: !!hasMeetingNotification },
    { key: 'created', label: '내가 만든', count: createdList.length, hasDot: false },
    { key: 'ended', label: '종료', count: endedList.length, hasDot: !!hasRatingNotificationForEndedEventsOption() },
  ];
  const currentList = listTab === 'created' ? createdList : listTab === 'ended' ? endedList : joinedList;
  // 빈 상태에 '모임 만들기' 버튼이 있으면 떠 있는 버튼은 숨긴다
  const isEmptyWithCreateButton = currentList.length === 0 && listTab !== 'ended';

  const renderListEmpty = () => {
    if (listTab === 'ended') {
      return (
        <View style={ts.empty}>
          <View style={ts.emptyArt}>
            <EmptyStateIcon name="noEnded" />
          </View>
          <Text style={ts.emptyTitle}>종료된 모임이 없어요</Text>
          <Text style={ts.emptyText}>모임이 종료되면 여기에서 확인할 수 있어요.</Text>
        </View>
      );
    }
    const isCreatedTab = listTab === 'created';
    return (
      <View style={ts.empty}>
        <View style={ts.emptyArt}>
          <EmptyStateIcon name={isCreatedTab ? 'noCreated' : 'noJoined'} />
        </View>
        <Text style={ts.emptyTitle}>{isCreatedTab ? '만든 모임이 없어요' : '참여 중인 모임이 없어요'}</Text>
        <Text style={ts.emptyText}>
          {isCreatedTab ? '직접 모임을 열고 함께 달려 보세요.' : '주변 모임에 참여하거나\n직접 모임을 열어 보세요.'}
        </Text>
        <View style={ts.emptyButtons}>
          <TouchableOpacity
            style={ts.emptyButton}
            onPress={() => navigation.navigate('MapTab', { activeToggle: 'events' })}
            accessibilityRole="button"
          >
            <Text style={ts.emptyButtonText}>모임 찾기</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[ts.emptyButton, ts.emptyButtonPrimary]}
            onPress={handleCreateEvent}
            accessibilityRole="button"
          >
            <Text style={[ts.emptyButtonText, ts.emptyButtonPrimaryText]}>모임 만들기</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderListRow = (event, index) => {
    const isLast = index === currentList.length - 1;
    if (listTab === 'created') {
      return (
        <ScheduleCard
          key={event.id || index}
          event={event}
          onEdit={() => handleEditEvent(event)}
          onDelete={() => handleDeleteEvent(event.id)}
          onPress={(e) => handleEventPress(e, 'myCreated')}
          isCreatedByMe={true}
          cardIndex={index}
          isLast={isLast}
          hasMeetingNotification={hasMeetingNotification}
          navigation={navigation}
          user={user}
        />
      );
    }
    if (listTab === 'ended') {
      return (
        <ScheduleCard
          key={event.id || index}
          event={event}
          onEdit={null} // 종료된 모임은 수정 불가
          onDelete={null}
          onPress={(e) => handleEventPress(e, 'endedEvents')}
          onEndedLongPress={handleEndedEventLongPressDelete}
          isCreatedByMe={event.isCreatedByUser}
          showOrganizerInfo={true}
          cardIndex={index}
          isLast={isLast}
          showJoinButton={false}
          isEnded={true}
          hasRatingNotification={hasRatingNotificationForEvent(event.id)}
          navigation={navigation}
          user={user}
        />
      );
    }
    return (
      <ScheduleCard
        key={event.id || index}
        event={event}
        onEdit={null} // 참여한 모임은 수정 불가
        onDelete={null} // 참여한 모임은 삭제 불가
        onPress={(e) => handleEventPress(e, 'myJoined')}
        isCreatedByMe={false}
        showOrganizerInfo={true}
        cardIndex={index}
        isLast={isLast}
        showJoinButton={true}
        hasMeetingNotification={hasMeetingNotification}
        navigation={navigation}
        user={user}
      />
    );
  };

  // 메인 모임 화면
  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* 모드 토글 (모임탭 최상단 고정 - 스크롤해도 항상 보임) */}
      <View style={styles.modeToggleWrap}>
        <View
          style={styles.modeToggleContainer}
          onLayout={(e) => setToggleTrackWidth(e.nativeEvent.layout.width)}
        >
          {toggleTrackWidth > 0 && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.modeTogglePill,
                {
                  width: (toggleTrackWidth - 8) / 2,
                  transform: [
                    {
                      translateX: toggleAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0, (toggleTrackWidth - 8) / 2],
                      }),
                    },
                  ],
                },
              ]}
            />
          )}
          <TouchableOpacity
            style={styles.modeToggleButton}
            activeOpacity={0.8}
            onPress={() => setMainMode('group')}
          >
            <Text style={[styles.modeToggleButtonText, mainMode === 'group' && styles.modeToggleButtonTextActive]}>
              같이 달리기
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.modeToggleButton}
            activeOpacity={0.8}
            onPress={() => setMainMode('feed')}
          >
            <Text style={[styles.modeToggleButtonText, mainMode === 'feed' && styles.modeToggleButtonTextActive]}>
              러닝 피드
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scrollContent, { flexGrow: 1, paddingBottom: tabBarSpace + (mainMode === 'group' ? 84 : 24) }]}
        onScroll={handleFeedScroll}
        scrollEventThrottle={16}
      >
        {/* 헤더 섹션 (러닝 피드에서만) */}
        {mainMode === 'feed' && (
          <View style={styles.headerSection}>
            <Text style={styles.title}>러닝 피드</Text>
            <Text style={styles.subtitle}>
              {`${EXTERNAL_FITNESS_LABEL}와 RunOn 러닝 기록을 함께 확인하고 공유 이미지를 저장해보세요`}
            </Text>
          </View>
        )}

        {mainMode === 'group' ? (
          <View style={ts.groupContent}>
            {/* 다가오는 내 모임 — 없으면 자리를 숨긴다 */}
            {nextUpcoming && (
              <>
                <Text style={ts.sectionTitle}>다가오는 내 모임</Text>
                <TouchableOpacity
                  style={ts.hero}
                  activeOpacity={0.85}
                  onPress={() => handleEventPress(
                    nextUpcoming.event,
                    nextUpcoming.event.isCreatedByUser ? 'myCreated' : 'myJoined'
                  )}
                  accessibilityRole="button"
                  accessibilityLabel={`다가오는 내 모임 ${nextUpcoming.event.title}`}
                >
                  <View style={ts.heroPhoto}>
                    {nextUpcoming.event.imageUrl ? (
                      <Image
                        source={{ uri: nextUpcoming.event.imageUrl }}
                        style={StyleSheet.absoluteFill}
                        resizeMode="cover"
                      />
                    ) : (
                      <Ionicons name="walk-outline" size={30} color={colors.TEXT_SECONDARY} />
                    )}
                    <View style={ts.heroDday}>
                      <Text style={ts.heroDdayText}>{formatDdayLabel(nextUpcoming.start)}</Text>
                    </View>
                    <View style={ts.heroWhen}>
                      <Text style={ts.heroWhenText}>{formatMyEventWhen(nextUpcoming.start)}</Text>
                    </View>
                  </View>
                  <View style={ts.heroBody}>
                    <Text style={ts.heroTitle} numberOfLines={1}>{nextUpcoming.event.title}</Text>
                    <Text style={ts.heroSub} numberOfLines={1}>
                      {[
                        nextUpcoming.event.location,
                        nextUpcoming.event.maxParticipants
                          ? `${getEventParticipantCount(nextUpcoming.event)}/${nextUpcoming.event.maxParticipants}명`
                          : `${getEventParticipantCount(nextUpcoming.event)}명`,
                      ].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                </TouchableOpacity>
              </>
            )}

            {/* 내 모임 목록 탭 */}
            <View style={ts.tabs}>
              {listTabs.map((tab) => {
                const selected = listTab === tab.key;
                return (
                  <TouchableOpacity
                    key={tab.key}
                    style={[ts.tab, selected && ts.tabOn]}
                    onPress={() => setListTab(tab.key)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${tab.label} ${tab.count}개${tab.hasDot ? ', 새 소식 있음' : ''}`}
                  >
                    <Text style={[ts.tabText, selected && ts.tabTextOn]}>
                      {tab.label}
                      <Text style={ts.tabCount}> {tab.count}</Text>
                    </Text>
                    {tab.hasDot && <View style={ts.tabDot} />}
                  </TouchableOpacity>
                );
              })}
            </View>

            {currentList.length === 0 ? renderListEmpty() : currentList.map(renderListRow)}
          </View>
        ) : (
          <>
            {/* 이번 주 요약 → 러닝 통계 (스펙: design/settings-feed-redesign/README.md) */}
            <TouchableOpacity
              style={ts.feedSummary}
              activeOpacity={0.85}
              onPress={() => navigation.navigate('RunningStats')}
              accessibilityRole="button"
              accessibilityLabel="러닝 통계 보기"
            >
              <View style={ts.feedSummaryBody}>
                <Text style={ts.feedSummaryLabel}>이번 주</Text>
                <Text style={ts.feedSummaryValue}>
                  {formatKm(weekSummary.totalDistanceMeters, 2)}km
                  <Text style={ts.feedSummaryCount}> · {weekSummary.runCount}회</Text>
                </Text>
              </View>
              <Text style={ts.feedSummaryLink}>통계 보기</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.TEXT_SECONDARY_STRONG} />
            </TouchableOpacity>

            {isFeedLoading ? (
              <View style={ts.feedNotice}>
                <ActivityIndicator size="small" color={colors.PRIMARY} />
                <Text style={ts.feedNoticeTitle}>러닝 기록을 불러오는 중</Text>
              </View>
            ) : feedErrorCode ? (
              <View style={ts.feedNotice}>
                <Text style={ts.feedNoticeTitle}>러닝 기록을 불러오지 못했어요</Text>
                <Text style={ts.feedNoticeText}>
                  {feedErrorCode === 'NO_PERMISSION'
                    ? `${EXTERNAL_FITNESS_LABEL} 권한을 확인해주세요.`
                    : '잠시 후 다시 시도해주세요.'}
                </Text>
                <TouchableOpacity style={ts.feedNoticeButton} onPress={loadRunningFeed} accessibilityRole="button">
                  <Text style={ts.feedNoticeButtonText}>다시 시도</Text>
                </TouchableOpacity>
              </View>
            ) : feedWorkouts.length === 0 ? (
              <View style={ts.feedNotice}>
                <Text style={ts.feedNoticeTitle}>아직 러닝 기록이 없어요</Text>
                <Text style={ts.feedNoticeText}>
                  RunOn으로 달리거나 {EXTERNAL_FITNESS_LABEL}를 연결하면{'\n'}기록이 여기에 쌓여요.
                </Text>
                <TouchableOpacity
                  style={ts.feedNoticeButton}
                  onPress={() => navigation.navigate('RunningTracker')}
                  accessibilityRole="button"
                >
                  <Text style={ts.feedNoticeButtonText}>러닝 시작하기</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={ts.feedList}>
                {feedWorkouts.slice(0, feedVisibleCount).map((workout) => {
                  const isRunOnWorkout = isRunOnWorkoutSource(workout);
                  const isRunOnLocalWorkout = isRunOnWorkout && `${workout?.id || ''}`.startsWith('runon-');
                  const workoutMeta = feedMetaMap?.[workout.id] || {};
                  const effortLevel = Number.isInteger(workoutMeta?.effortLevel)
                    ? Math.max(0, Math.min(10, workoutMeta.effortLevel))
                    : null;
                  const savedMemo = `${workoutMeta?.memo || ''}`.trim();
                  const isEffortOpen = expandedEffortWorkoutId === workout.id;
                  const isMemoOpen = expandedMemoWorkoutId === workout.id;
                  const startedAt = workout.startTime ? new Date(workout.startTime) : null;
                  const dateLabel = startedAt
                    ? startedAt.toLocaleDateString('ko-KR', {
                        month: 'long',
                        day: 'numeric',
                        weekday: 'short',
                      })
                    : '날짜 정보 없음';
                  const timeLabel = startedAt
                    ? startedAt.toLocaleTimeString('ko-KR', {
                        hour: 'numeric',
                        minute: '2-digit',
                        hour12: true,
                      })
                    : '';

                  return (
                    <TouchableOpacity
                      key={workout.id}
                      style={ts.feedCard}
                      activeOpacity={1}
                      onLongPress={() => {
                        if (isRunOnLocalWorkout) confirmDeleteWorkout(workout);
                      }}
                      delayLongPress={350}
                    >
                      <View style={ts.feedHead}>
                        <Text style={ts.feedWhen} numberOfLines={1}>
                          {[dateLabel, timeLabel].filter(Boolean).join(' · ')}
                        </Text>
                        {isRunOnLocalWorkout && (
                          <TouchableOpacity
                            style={ts.feedMore}
                            onPress={() => confirmDeleteWorkout(workout)}
                            accessibilityRole="button"
                            accessibilityLabel="기록 삭제"
                          >
                            <Ionicons name="ellipsis-horizontal" size={20} color={colors.TEXT_SECONDARY} />
                          </TouchableOpacity>
                        )}
                      </View>

                      <View style={ts.feedChips}>
                        <View style={[ts.feedChip, isRunOnWorkout && ts.feedChipRunOn]}>
                          <Text style={[ts.feedChipText, isRunOnWorkout && ts.feedChipTextRunOn]}>
                            {workout.sourceLabel || 'RunOn'}
                          </Text>
                        </View>
                        {effortLevel !== null && (
                          <View style={ts.feedChip}>
                            <View style={[ts.feedChipDot, { backgroundColor: EFFORT_COLORS[effortLevel] || colors.PRIMARY }]} />
                            <Text style={ts.feedChipText}>강도 {effortLevel}/10</Text>
                          </View>
                        )}
                      </View>

                      {Array.isArray(workout.routeCoordinates) && workout.routeCoordinates.length >= 2 && (
                        <View style={ts.feedMap}>
                          <RouteMapSnapshot
                            coordinates={workout.routeCoordinates}
                            workoutId={workout.id}
                            // 카드 안쪽 폭과 같아야 경로가 가운데 온다: 목록 여백 32 + 카드 테두리 2 + 지도 여백 32
                            width={Dimensions.get('window').width - 66}
                          />
                        </View>
                      )}

                      <View style={ts.feedStats}>
                        {[
                          { label: '거리', value: workout.distance },
                          { label: '페이스', value: workout.pace },
                          { label: '시간', value: workout.duration },
                        ].map((stat) => (
                          <View key={stat.label} style={ts.feedStat}>
                            <Text style={ts.feedStatValue} numberOfLines={1} adjustsFontSizeToFit>{stat.value}</Text>
                            <Text style={ts.feedStatLabel}>{stat.label}</Text>
                          </View>
                        ))}
                      </View>

                      {/* 저장한 메모는 접혀 있어도 보인다 */}
                      {!!savedMemo && !isMemoOpen && (
                        <Text style={ts.feedMemo}>{savedMemo}</Text>
                      )}

                      {isEffortOpen && (
                        <View style={ts.feedPanel}>
                          <View style={ts.feedPanelHead}>
                            <Text style={ts.feedPanelTitle}>오늘 훈련 강도는 어땠나요?</Text>
                            <Text style={ts.feedPanelValue}>{effortLevel ?? 0} / 10</Text>
                          </View>
                          <View style={ts.feedEffortRow}>
                            {Array.from({ length: 11 }).map((_, level) => {
                              const isActive = effortLevel !== null && level <= effortLevel;
                              return (
                                <TouchableOpacity
                                  key={`${workout.id}-effort-${level}`}
                                  style={ts.feedEffortTap}
                                  onPress={() => handleEffortSelect(workout.id, level)}
                                  accessibilityRole="button"
                                  accessibilityLabel={`강도 ${level}`}
                                >
                                  <View
                                    style={[
                                      ts.feedEffortBar,
                                      isActive && { backgroundColor: EFFORT_COLORS[level] || colors.PRIMARY },
                                    ]}
                                  />
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                          <View style={ts.feedEffortLabels}>
                            <Text style={ts.feedEffortLabel}>가벼움</Text>
                            <Text style={ts.feedEffortLabel}>보통</Text>
                            <Text style={ts.feedEffortLabel}>최대</Text>
                          </View>
                        </View>
                      )}

                      {isMemoOpen && (
                        <View style={ts.feedPanel}>
                          <TextInput
                            style={ts.feedMemoInput}
                            placeholder="메모를 입력하세요"
                            placeholderTextColor={colors.TEXT_SECONDARY}
                            multiline
                            value={memoDraftMap?.[workout.id] ?? savedMemo}
                            onChangeText={(text) => handleMemoDraftChange(workout.id, text)}
                          />
                          <View style={ts.feedPanelHead}>
                            <Text style={ts.feedEffortLabel}>이 기기에만 저장돼요</Text>
                            <TouchableOpacity
                              style={ts.feedMemoSave}
                              onPress={() => handleFeedMemoSave(workout.id)}
                              accessibilityRole="button"
                            >
                              <Text style={ts.feedMemoSaveText}>저장</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      )}

                      <View style={ts.feedActions}>
                        {[
                          { label: '강도', icon: 'speedometer-outline', on: isEffortOpen, onPress: () => handleFeedLikePress(workout) },
                          { label: '메모', icon: 'create-outline', on: isMemoOpen, onPress: () => handleFeedMemoPress(workout) },
                          { label: '공유', icon: 'share-outline', on: false, onPress: () => handleFeedSharePress(workout) },
                        ].map((action) => (
                          <TouchableOpacity
                            key={action.label}
                            style={ts.feedAction}
                            onPress={action.onPress}
                            accessibilityRole="button"
                          >
                            <Ionicons
                              name={action.icon}
                              size={18}
                              color={action.on ? colors.TEXT : colors.TEXT_SECONDARY_STRONG}
                            />
                            <Text style={[ts.feedActionText, action.on && ts.feedActionTextOn]}>{action.label}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </>
        )}


      </ScrollView>

      {/* 떠 있는 모임 만들기 버튼 */}
      {mainMode === 'group' && !isEmptyWithCreateButton && (
        <TouchableOpacity
          style={[ts.fab, { bottom: tabBarSpace + 12 }]}
          onPress={handleCreateEvent}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="모임 만들기"
        >
          <Ionicons name="add" size={20} color={colors.ON_PRIMARY} />
          <Text style={ts.fabText}>모임 만들기</Text>
        </TouchableOpacity>
      )}

      {/* 러닝매너 작성 모달창 */}
      <Modal
        visible={showRunningMannerModal}
        transparent={true}
        animationType="slide"
        onRequestClose={hideRunningMannerModal}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>오늘 러닝은 어땠나요?</Text>
            </View>
            
            {runningMannerEvent && (
              <View style={styles.modalEventInfo}>
                <Text style={styles.modalEventTitle}>{runningMannerEvent.title}</Text>
                <View style={styles.modalEventDetails}>
                  <View style={styles.modalEventDetailItem}>
                    <Ionicons name="calendar" size={16} color="#666666" />
                    <Text style={styles.modalEventDetailText}>
                      {runningMannerEvent.date ? 
                        new Date(runningMannerEvent.date).toLocaleDateString('ko-KR', {
                          month: 'long',
                          day: 'numeric',
                          weekday: 'short'
                        }) : '날짜 미정'
                      }
                    </Text>
                  </View>
                  <View style={styles.modalEventDetailItem}>
                    <Ionicons name="time" size={16} color="#666666" />
                    <Text style={styles.modalEventDetailText}>
                      {runningMannerEvent.time || '시간 미정'}
                    </Text>
                  </View>
                  <View style={styles.modalEventDetailItem}>
                    <Ionicons name="location" size={16} color="#666666" />
                    <Text style={styles.modalEventDetailText}>
                      {runningMannerEvent.location || '장소 미정'}
                    </Text>
                  </View>
                </View>
              </View>
            )}
            
            <Text style={styles.modalMessage}>
              러닝매너를 작성해주세요!
            </Text>
            
            <View style={styles.modalButtons}>
              <TouchableOpacity 
                style={styles.modalButtonSecondary}
                onPress={hideRunningMannerModal}
              >
                <Text style={styles.modalButtonSecondaryText}>나중에</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={styles.modalButtonPrimary}
                onPress={handleRunningMannerWrite}
              >
                <Text style={styles.modalButtonPrimaryText}>네</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* 러닝 피드 공유 모달 */}
      <RunningShareModal
        visible={showFeedShareModal}
        onClose={handleFeedShareClose}
        showRoute={true}
        workoutSource={selectedFeedWorkout?.sourceLabel || selectedFeedWorkout?.sourceName || null}
        workoutData={{
          distance: selectedFeedWorkout?.distance || '0m',
          pace: selectedFeedWorkout?.pace || '0:00/km',
          duration: selectedFeedWorkout?.duration || '0s',
          calories: selectedFeedWorkout?.calories || 0,
          routeCoordinates: selectedFeedWorkout?.routeCoordinates || [],
        }}
        presetWorkoutData={selectedFeedWorkout ? {
          distance: selectedFeedWorkout.distance,
          pace: selectedFeedWorkout.pace,
          duration: selectedFeedWorkout.duration,
          calories: selectedFeedWorkout.calories,
          routeCoordinates: selectedFeedWorkout.routeCoordinates || [],
        } : null}
        eventData={selectedFeedWorkout?.startTime ? {
          title: '러닝 피드',
          location: '한강',
          date: formatDateToEventDate(new Date(selectedFeedWorkout.startTime)),
          time: formatDateToEventTime(new Date(selectedFeedWorkout.startTime)),
          organizer: user?.displayName || '나',
        } : null}
        onShareComplete={handleFeedShareClose}
      />
    </SafeAreaView>
  );
};

const ScheduleCard = ({ event, onEdit, onDelete, onPress, onEndedLongPress, isCreatedByMe = false, showOrganizerInfo = false, cardIndex, showJoinButton = true, isEnded = false, isLast = false, hasRatingNotification = false, hasMeetingNotification = false, navigation, user }) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const ts = useMemo(() => createTabStyles(colors, isDark), [colors, isDark]);
  const [showActionModal, setShowActionModal] = useState(false);
  const [isButtonPressed, setIsButtonPressed] = useState(false);
  const [isEvaluationCompleted, setIsEvaluationCompleted] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const actionModalBackdropOpacity = useRef(new Animated.Value(0)).current;
  const actionSheetTranslateY = useRef(new Animated.Value(300)).current;
  

  useEffect(() => {
    if (showActionModal) {
      actionModalBackdropOpacity.setValue(0);
      actionSheetTranslateY.setValue(300);

      Animated.parallel([
        Animated.timing(actionModalBackdropOpacity, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }),
        Animated.spring(actionSheetTranslateY, {
          toValue: 0,
          tension: 65,
          friction: 11,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [showActionModal, actionModalBackdropOpacity, actionSheetTranslateY]);

  const closeActionModal = useCallback((afterClose) => {
    Animated.parallel([
      Animated.timing(actionModalBackdropOpacity, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.timing(actionSheetTranslateY, {
        toValue: 300,
        duration: 250,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setShowActionModal(false);
      
      if (typeof afterClose === 'function') {
        afterClose();
      }
    });
  }, [actionModalBackdropOpacity, actionSheetTranslateY]);

  // 평가 완료 여부 확인 함수
  const checkEvaluationStatus = async () => {
    if (!user?.uid || !event.id || !isEnded) return;
    
    try {
      const completed = await evaluationService.isEvaluationCompleted(event.id, user.uid);
      setIsEvaluationCompleted(completed);
    } catch (error) {
      setIsEvaluationCompleted(false);
    }
  };

  // 평가 완료 여부 확인
  useEffect(() => {
    checkEvaluationStatus();
  }, [user?.uid, event.id, isEnded]);

  // 화면이 포커스될 때마다 평가 완료 상태 확인
  useFocusEffect(
    useCallback(() => {
      if (isEnded) {
        checkEvaluationStatus();
      }
    }, [isEnded, user?.uid, event.id])
  );

  // 공유 버튼 클릭 함수
  const handleSharePress = (event) => {
    setShowShareModal(true);
  };

  // 공유 모달 닫기 함수
  const handleShareClose = () => {
    setShowShareModal(false);
  };

  // 공유 완료 함수
  const handleShareComplete = () => {
    setShowShareModal(false);
  };

  // 러닝매너 작성 함수 (EventDetailScreen 로직 활용)
  const handleEvaluationPress = async (event) => {
    try {
      // 참여자 목록 데이터 생성
      const hostName = event.organizer || '알 수 없음';
      const currentParticipants = Array.isArray(event.participants) ? event.participants.length : (event.participants || 1);
      
      const isCurrentUserHost = user && (
        user.displayName === hostName || 
        user.email?.split('@')[0] === hostName ||
        hostName === '나'
      );
      
      const hostParticipant = isCurrentUserHost ? {
        id: user.uid, // 실제 사용자 ID 사용
        name: user.displayName || user.email?.split('@')[0] || '나',
        profileImage: user.photoURL || null,
        isHost: true,
        role: 'host',
        bio: user.bio || '새벽 러닝의 매력을 알려드리는 코치입니다!'
      } : {
        id: event.organizerId, // 실제 호스트 ID 사용
        name: hostName,
        profileImage: null,
        isHost: true,
        role: 'host',
        bio: '새벽 러닝의 매력을 알려드리는 코치입니다!'
      };

      // 실제 참여자 목록 생성 (EventDetailScreen과 동일한 로직)
      let participantsList = [];
      if (event.participants && Array.isArray(event.participants)) {
        participantsList = await Promise.all(
          event.participants.map(async (participantId, index) => {
            try {
              // Firestore에서 참여자 프로필 정보 가져오기
              const userProfile = await firestoreService.getUserProfile(participantId);
              
              const isHost = event.organizerId === participantId;
              const hostName = event.organizer || '알 수 없음';
              
              // file:// 로컬 경로는 타 사용자 기기에서 열 수 없어 제외
              const imageCandidates = [
                userProfile?.photoURL,
                userProfile?.profileImage,
                userProfile?.profile?.profileImage
              ];
              const profileImage = imageCandidates.find(
                (url) => typeof url === 'string' && url.startsWith('http')
              ) || null;
              
              return {
                id: participantId, // 실제 사용자 ID 사용
                name: isHost ? hostName : (userProfile?.profile?.nickname || userProfile?.displayName),
                profileImage: profileImage,
                isHost: isHost,
                level: userProfile?.profile?.level || '초급',
                mannerScore: userProfile?.profile?.mannerScore || 5.0,
                totalParticipated: userProfile?.profile?.totalParticipated || 0,
                thisMonth: userProfile?.profile?.thisMonth || 0,
                hostedEvents: userProfile?.profile?.hostedEvents || 0,
                joinDate: event.createdAt ? new Date(event.createdAt).toLocaleDateString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit' }).replace(/\./g, '.') : '날짜 없음',
                bio: userProfile?.profile?.bio || '자기소개를 입력해주세요.',
                runningProfile: userProfile?.profile || null,
                age: userProfile?.profile?.age || null,
                gender: userProfile?.gender || userProfile?.profile?.gender || null,
                userId: participantId
              };
            } catch (error) {
              return {
                id: participantId, // 실제 사용자 ID 사용
                name: null,
                profileImage: null,
                isHost: event.organizerId === participantId,
                level: '초급',
                mannerScore: 5.0,
                totalParticipated: 0,
                thisMonth: 0,
                hostedEvents: 0,
                joinDate: '날짜 없음',
                bio: '자기소개를 입력해주세요.',
                runningProfile: null,
                age: null,
                gender: null,
                userId: participantId
              };
            }
          })
        );
      }

      // 실제 모임 참여자 데이터 사용
      const actualParticipants = participantsList.length > 0 
        ? participantsList 
        : [hostParticipant]; // 참여자 데이터가 없으면 호스트만
      
      
      // Date 객체를 문자열로 변환하여 직렬화 가능하게 만듦
      const serializableEvent = {
        ...event,
        date: event.date ? (typeof event.date.toISOString === 'function' ? event.date.toISOString() : event.date) : null,
        createdAt: event.createdAt ? (typeof event.createdAt.toISOString === 'function' ? event.createdAt.toISOString() : event.createdAt) : null,
        updatedAt: event.updatedAt ? (typeof event.updatedAt.toISOString === 'function' ? event.updatedAt.toISOString() : event.updatedAt) : null
      };
      
      navigation.navigate('RunningMeetingReview', { 
        event: serializableEvent, 
        participants: actualParticipants,
        onEvaluationComplete: () => {
          // 러닝매너 작성 완료 후 상태 업데이트
          setIsEvaluationCompleted(true);
        }
      });
    } catch (error) {
      Alert.alert('오류', '참여자 정보를 불러오는 중 오류가 발생했습니다.');
    }
  };

  const formatDateWithoutYear = (dateString) => {
    if (!dateString) return '';
    
    // 이미 요일이 포함된 형식인 경우 (예: "1월 18일 (목)") 그대로 반환
    if (dateString.includes('(') && dateString.includes(')')) {
      return dateString;
    }
    
    // "2024년 1월 18일" 또는 ISO 형식을 "1월 18일 (요일)" 형식으로 변환
    try {
      let date;
      if (dateString.includes('년')) {
        // 한국어 형식: "2024년 1월 18일"
        const cleaned = dateString.replace(/^\d{4}년\s*/, '');
        const match = cleaned.match(/(\d{1,2})월\s*(\d{1,2})일/);
        if (match) {
          const month = parseInt(match[1]);
          const day = parseInt(match[2]);
          date = new Date(new Date().getFullYear(), month - 1, day);
        }
      } else {
        // ISO 형식: "2024-01-18"
        date = new Date(dateString);
      }
      
      if (date && !isNaN(date.getTime())) {
        const month = date.getMonth() + 1;
        const day = date.getDate();
        const dayOfWeek = ['일', '월', '화', '수', '목', '금', '토'][date.getDay()];
        return `${month}월 ${day}일 (${dayOfWeek})`;
      }
    } catch (error) {
      // 날짜 파싱 오류 - 기본값 사용
    }
    
    // 파싱 실패 시 연도만 제거하여 반환
    return dateString.replace(/^\d{4}년\s*/, '');
  };

  const handleEditAction = () => {
    closeActionModal(() => {
      onEdit();
    });
  };

  const handleDeleteAction = () => {
    closeActionModal(() => {
      onDelete();
    });
  };

  const handleLeaveEvent = () => {
    closeActionModal();
    Alert.alert(
      '모임 나가기',
      '이 모임에서 나가시겠습니까?',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '나가기',
          style: 'destructive',
          onPress: () => {
            if (onDelete) onDelete();
          },
        },
      ]
    );
  };

  const handleShareMeetingLink = useCallback(async () => {
    try {
      if (!event?.id) {
        Alert.alert('오류', '모임 링크를 생성할 수 없습니다.');
        return;
      }

      const projectId = ENV.firebaseProjectId || 'runon-production-app';
      const cacheVersion = Date.now();
      const meetingLink = `https://us-central1-${projectId}.cloudfunctions.net/eventShare?eventId=${encodeURIComponent(event.id)}&v=${cacheVersion}`;
      const setStringAsync =
        Clipboard?.setStringAsync ||
        Clipboard?.setString;

      if (typeof setStringAsync !== 'function') {
        throw new Error('Clipboard module unavailable');
      }

      await setStringAsync(meetingLink);
      Alert.alert('안내', '모임공유링크가 복사되었습니다');
    } catch (error) {
      console.error('모임 공유 링크 복사 실패:', error);
      try {
        if (!event?.id) {
          Alert.alert('오류', '모임 링크를 생성할 수 없습니다.');
          return;
        }
        const projectId = ENV.firebaseProjectId || 'runon-production-app';
        const cacheVersion = Date.now();
        const meetingLink = `https://us-central1-${projectId}.cloudfunctions.net/eventShare?eventId=${encodeURIComponent(event.id)}&v=${cacheVersion}`;
        await Share.share({ message: meetingLink });
      } catch (shareError) {
        console.error('모임 공유 시트 실행 실패:', shareError);
        Alert.alert('오류', '모임 공유 링크 복사에 실패했습니다.');
      }
    }
  }, [event?.id]);

  const handleCardPress = () => {
    // 버튼이 눌린 상태가 아닐 때만 카드 클릭 이벤트 실행
    if (!isButtonPressed && onPress) {
      onPress(event);
    }
    // 상태 초기화
    setTimeout(() => setIsButtonPressed(false), 100);
  };

  const start = parseEventStart(event);
  const participantCount = getEventParticipantCount(event);
  const fallbackDate = event.date ? formatDateWithoutYear(`${event.date}`) : '날짜 없음';
  const whenLabel = isEnded
    ? (start ? formatMyEventDate(start) : fallbackDate)
    : (start ? formatMyEventWhen(start) : `${fallbackDate} ${event.time || ''}`.trim());
  // D-day 는 아직 시작하지 않은 모임에만
  const ddayLabel = !isEnded && start && start.getTime() > Date.now() ? formatDdayLabel(start) : null;
  const subLabel = (isEnded
    ? [event.location, `${participantCount}명 참여`]
    : [
        event.location,
        event.distance ? `${event.distance}km` : null,
        event.maxParticipants ? `${participantCount}/${event.maxParticipants}명` : `${participantCount}명`,
      ]
  ).filter(Boolean).join(' · ');
  const canManage = isCreatedByMe && typeof onEdit === 'function' && typeof onDelete === 'function';

  return (
    <TouchableOpacity
      style={[ts.row, isLast && ts.rowLast]}
      onPress={handleCardPress}
      onLongPress={isEnded && typeof onEndedLongPress === 'function' ? () => onEndedLongPress(event) : undefined}
      delayLongPress={isEnded && typeof onEndedLongPress === 'function' ? 450 : undefined}
      activeOpacity={0.8}
    >
      <View>
        {event.imageUrl ? (
          <Image source={{ uri: event.imageUrl }} style={ts.rowThumb} resizeMode="cover" />
        ) : (
          <View style={[ts.rowThumb, ts.rowThumbPlaceholder]}>
            <Ionicons name="walk-outline" size={24} color={colors.TEXT_SECONDARY} />
          </View>
        )}
        {(hasRatingNotification || hasMeetingNotification) && <View style={ts.rowDot} />}
      </View>

      <View style={ts.rowBody}>
        <View style={ts.rowWhenLine}>
          <Text style={ts.rowWhen} numberOfLines={1}>{whenLabel}</Text>
          {!!ddayLabel && (
            <View style={ts.ddayChip}>
              <Text style={ts.ddayChipText}>{ddayLabel}</Text>
            </View>
          )}
        </View>
        <Text style={ts.rowTitle} numberOfLines={1}>{event.title}</Text>
        <Text style={ts.rowSub} numberOfLines={1}>{subLabel}</Text>
      </View>

      {isEnded ? (
        isEvaluationCompleted ? (
          <View style={ts.rowActions}>
            <View style={[ts.rowButton, ts.rowButtonDone]}>
              <Text style={[ts.rowButtonText, ts.rowButtonDoneText]}>작성 완료</Text>
            </View>
            <TouchableOpacity
              style={ts.rowIconButton}
              onPress={() => handleSharePress(event)}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="러닝 기록 공유"
            >
              <Ionicons name="share-outline" size={18} color={colors.TEXT_SECONDARY} />
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity
            style={ts.rowButton}
            onPress={() => handleEvaluationPress(event)}
            accessibilityRole="button"
          >
            <Text style={ts.rowButtonText}>러닝매너 작성</Text>
          </TouchableOpacity>
        )
      ) : (
        <TouchableOpacity
          style={ts.rowIconButton}
          onPress={() => {
            setIsButtonPressed(true);
            setShowActionModal(true);
          }}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="모임 메뉴"
        >
          <Ionicons name="ellipsis-horizontal" size={20} color={colors.TEXT_SECONDARY} />
        </TouchableOpacity>
      )}

      {/* 액션 모달 */}
      <Modal
        visible={showActionModal}
        transparent={true}
        animationType="none"
        onRequestClose={closeActionModal}
      >
        <TouchableOpacity 
          style={styles.actionModalOverlay}
          activeOpacity={1} 
          onPress={closeActionModal}
        >
          <Animated.View
            style={[
              styles.actionModalBackdrop,
              { opacity: actionModalBackdropOpacity }
            ]}
          />
          <Animated.View
            style={[
              styles.bottomModalContainer,
              { transform: [{ translateY: actionSheetTranslateY }] }
            ]}
          >
            <View style={styles.bottomModal}>
              <TouchableOpacity
                style={styles.bottomMenuItem}
                onPress={() => closeActionModal(() => handleShareMeetingLink())}
              >
                <Text style={styles.bottomMenuItemText}>모임 링크 복사</Text>
              </TouchableOpacity>
              {canManage && (
                <>
                  <TouchableOpacity
                    style={styles.bottomMenuItem}
                    onPress={handleEditAction}
                  >
                    <Text style={styles.bottomMenuItemText}>수정</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.bottomMenuItem}
                    onPress={handleDeleteAction}
                  >
                    <Text style={[styles.bottomMenuItemText, styles.bottomMenuItemTextDelete]}>삭제</Text>
                  </TouchableOpacity>
                </>
              )}
              <View style={styles.bottomModalSeparator} />
              <TouchableOpacity 
                style={styles.bottomMenuItem} 
                onPress={closeActionModal}
              >
                <Text style={styles.bottomMenuItemText}>닫기</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        </TouchableOpacity>
      </Modal>

      {/* 공유 모달 */}
      <RunningShareModal
        visible={showShareModal}
        onClose={handleShareClose}
        workoutSource={event?.sourceLabel || event?.sourceName || null}
        workoutData={{
          distance: event.distance || 0,
          pace: event.pace || '0:00',
          duration: event.duration || 0,
          calories: event.calories || 0,
          routeCoordinates: event.routeCoordinates || []
        }}
        eventData={{
          title: event.title,
          location: event.location,
          date: event.date,
          time: event.time,
          organizer: event.organizer
        }}
        onShareComplete={handleShareComplete}
      />
    </TouchableOpacity>
  );
};

// 확정된 모임 장소 마커 색 (시스템 레드). 미확정 중앙 핀의 시안 PRIMARY와 대비되도록
// 의도적으로 고정색을 쓴다 — 라이트/다크 어느 쪽에서도 "확정" 신호가 같아야 한다.
const CONFIRMED_MARKER_COLOR = '#FF3B30';

// 모임 제목 최대 글자 수 (카드에서 두 줄을 넘지 않도록)
const TITLE_MAX_LENGTH = 30;

// 지도 중심이 확정 마커와 "겹쳤다"고 볼 기준 — 현재 보이는 범위의 4% 이내
// (지도 높이 420px 기준 약 17px. 살짝만 끌어도 중앙 핀이 다시 나타난다)
const CENTER_PIN_SNAP_RATIO = 0.04;

const isCenterOnMarker = (region, markerCoord) => {
  if (!region || !markerCoord) return false;
  return (
    Math.abs(region.latitude - markerCoord.latitude) < region.latitudeDelta * CENTER_PIN_SNAP_RATIO &&
    Math.abs(region.longitude - markerCoord.longitude) < region.longitudeDelta * CENTER_PIN_SNAP_RATIO
  );
};

/**
 * 모임 생성 2단계 인라인 지도 (Google Maps)
 *
 * 위치 지정 방식은 중앙 고정 핀 하나뿐이다 — 지도를 끌어 원하는 지점을 중앙 시안 핀에 맞추고
 * 핀을 누르면 그 자리에 빨간 마커가 확정된다. 확정 순간 시안 핀은 숨겨져서,
 * 사용자 눈에는 "핀이 빨갛게 변하며 지도에 박히는" 것으로 보인다.
 * 지도를 다시 끌면 마커에서 멀어지는 순간 시안 핀이 되돌아온다.
 *
 * 반드시 모듈 스코프에 둘 것 — 부모 함수 안에서 정의하면 부모가 리렌더될 때마다
 * 새 컴포넌트 타입이 만들어져 지도가 언마운트/리마운트되고 카메라가 initialRegion으로 튄다.
 */
const InlineMapComponent = React.memo(({
  selectedLocation,
  markerCoord,
  onCommitCoord,
  inlineMapRef,
  onCurrentLocationPress,
  mapCenterRef,
}) => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const initialRegion = useMemo(() => {
    if (!selectedLocation?.lat || !selectedLocation?.lng) return null;
    return {
      latitude: selectedLocation.lat,
      longitude: selectedLocation.lng,
      latitudeDelta: 0.005,
      longitudeDelta: 0.005,
    };
  }, [selectedLocation?.lat, selectedLocation?.lng]);

  // 지도 중심 추적 (중앙 고정 핀이 가리키는 위치).
  // 확정 후 정렬 애니메이션에서 줌을 그대로 유지하려면 delta까지 함께 들고 있어야 한다.
  const centerRegionRef = useRef(initialRegion ? { ...initialRegion } : null);

  // onRegionChange가 준 region을 안전한 형태로 정규화 (비정상 값이면 null → 이후 동작 전부 skip)
  const normalizeRegion = useCallback((region) => {
    if (!Number.isFinite(region?.latitude) || !Number.isFinite(region?.longitude)) return null;
    const prev = centerRegionRef.current;
    return {
      latitude: region.latitude,
      longitude: region.longitude,
      latitudeDelta: Number.isFinite(region.latitudeDelta)
        ? region.latitudeDelta
        : (prev?.latitudeDelta ?? 0.005),
      longitudeDelta: Number.isFinite(region.longitudeDelta)
        ? region.longitudeDelta
        : (prev?.longitudeDelta ?? 0.005),
    };
  }, []);

  // 확정 마커가 화면 중앙에 있으면 중앙 핀을 숨긴다 (겹쳐서 색 변화가 안 보이므로)
  const [centerPinHidden, setCenterPinHidden] = useState(!!markerCoord);

  // 확정 직후 정렬 애니메이션 동안에는 핀 표시를 건드리지 않는다 (깜빡임 방지)
  const suppressPinRef = useRef(false);

  // 드래그 중에도 즉시 반응하도록 onRegionChange(연속 호출)로 추적한다.
  // 실제 setState는 표시 여부가 뒤집힐 때만 일어나므로 리렌더 비용은 거의 없다.
  const handleRegionChange = useCallback((region) => {
    const next = normalizeRegion(region);
    if (!next) return;
    centerRegionRef.current = next;
    if (suppressPinRef.current) return;

    const hidden = isCenterOnMarker(next, markerCoord);
    setCenterPinHidden((prev) => (prev === hidden ? prev : hidden));
  }, [markerCoord, normalizeRegion]);

  const handleRegionChangeComplete = useCallback((region) => {
    const next = normalizeRegion(region);
    if (!next) return;
    centerRegionRef.current = next;
    // 장소명 검색 시 현재 보고 있는 지역을 기준으로 정렬하기 위해 부모에도 공유
    if (mapCenterRef) {
      mapCenterRef.current = { lat: next.latitude, lng: next.longitude };
    }
  }, [mapCenterRef, normalizeRegion]);

  // 중앙 고정 핀을 눌러 현재 지도 중심을 모임 장소로 확정
  const handleCenterPinPress = useCallback(() => {
    const region = centerRegionRef.current;
    if (!region) return;

    onCommitCoord(region.latitude, region.longitude);
    setCenterPinHidden(true);
    suppressPinRef.current = true;
    setTimeout(() => { suppressPinRef.current = false; }, 400);

    // 확정 지점을 화면 정중앙으로 정렬. 관성 스크롤 도중 눌러 중심이 미세하게
    // 어긋났을 때를 보정한다. 현재 delta를 그대로 넘기므로 줌 레벨은 유지된다.
    //
    // animateCamera가 아니라 animateToRegion을 쓴다 — 여기에 duration을 객체로 넘겨
    // iOS에서 앱이 강제 종료됐고(New Arch TurboModule은 인자 타입이 틀리면 네이티브 abort),
    // animateToRegion은 MapScreen·RunningTrackerScreen에서 실기기 검증된 경로다.
    // 인자는 (region, duration "숫자") — 객체를 넘기면 안 된다.
    try {
      inlineMapRef?.current?.animateToRegion(
        {
          latitude: region.latitude,
          longitude: region.longitude,
          latitudeDelta: region.latitudeDelta,
          longitudeDelta: region.longitudeDelta,
        },
        300
      );
    } catch (error) {
      // 정렬은 미세 보정일 뿐이라 실패해도 확정 자체는 이미 끝났다. 앱을 죽이지 않는다.
      console.log('지도 중앙 정렬 실패(무시):', error);
    }
  }, [onCommitCoord, inlineMapRef]);

  if (!initialRegion) return null;

  // 확정된 마커가 없으면 중앙 핀은 무조건 보여야 한다.
  // (같은 장소를 다시 검색해 카메라가 실제로 움직이지 않으면 onRegionChange가 안 오는데,
  //  숨김 상태가 그대로 굳으면 확정할 방법이 사라진다)
  const showCenterPin = !markerCoord || !centerPinHidden;

  return (
    <View style={styles.inlineMapSection}>
      <View style={styles.inlineMapContainer}>
        <MapView
          ref={inlineMapRef}
          provider={PROVIDER_GOOGLE}
          style={{ flex: 1 }}
          initialRegion={initialRegion}
          onRegionChange={handleRegionChange}
          onRegionChangeComplete={handleRegionChangeComplete}
          showsUserLocation={true}
          showsMyLocationButton={false}
          showsCompass={false}
          mapType="standard"
        >
          {/* Android는 커스텀 자식(View) 마커 금지 — New Arch(Fabric) + react-native-maps에서
              검은 박스로 렌더된다(#5877). 네이티브 기본 핀에 색만 지정한다.
              iOS 프로젝트는 커스텀 View 마커가 정상이라 그쪽 구현과 다르다. */}
          {markerCoord && (
            <Marker coordinate={markerCoord} pinColor={CONFIRMED_MARKER_COLOR} />
          )}
        </MapView>

        {/* 중앙 고정 핀 오버레이 — 지도를 움직여 위치를 맞추고 핀을 눌러 확정 */}
        {showCenterPin && (
          <View style={styles.centerPinOverlay} pointerEvents="box-none">
            <TouchableOpacity
              style={styles.centerPinTouchable}
              onPress={handleCenterPinPress}
              activeOpacity={0.85}
            >
              <View style={styles.centerPinBadge}>
                <Text style={styles.centerPinBadgeText}>여기로 지정</Text>
              </View>
              <Ionicons
                name="location"
                size={40}
                color={colors.PRIMARY}
                style={styles.centerPinIcon}
              />
            </TouchableOpacity>
          </View>
        )}
        {markerCoord && (
          <View style={styles.locationConfirmedBadge} pointerEvents="none">
            <Ionicons name="checkmark-circle" size={14} color={colors.SUCCESS} />
            <Text style={styles.locationConfirmedBadgeText}>장소 확정됨</Text>
          </View>
        )}

        <TouchableOpacity
          style={styles.currentLocationButton}
          onPress={onCurrentLocationPress}
          activeOpacity={0.8}
        >
          <Ionicons name="locate" size={22} color={colors.PRIMARY} />
        </TouchableOpacity>
      </View>
    </View>
  );
});

const RunningEventCreationFlow = ({ onEventCreated, onClose, editingEvent }) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const fs = useMemo(() => createFlowStyles(colors, isDark), [colors, isDark]);
  // 입력 중인 칸 (테두리 강조용)
  const [focusedField, setFocusedField] = useState(null);
  const { user, updateUserProfile } = useAuth();
  const [currentStep, setCurrentStep] = useState(1);
  // 하단 고정 버튼(이전/다음) 영역의 실제 높이. 콘텐츠가 그 뒤에 가려지지 않도록 스크롤 하단 여백으로 쓴다.
  // (Android는 시스템 내비게이션 바 높이(insets.bottom)가 더해져 고정값 80으로는 마지막 콘텐츠가 잘림)
  const [bottomNavHeight, setBottomNavHeight] = useState(80);
  const [userProfile, setUserProfile] = useState(null);
  const [eventType, setEventType] = useState(editingEvent?.type || '');
  const [title, setTitle] = useState(editingEvent?.title || '');
  const [description, setDescription] = useState(editingEvent?.description || '');
  // 모임 사진: 수정 중이면 기존 사진 주소(http), 새로 고르면 기기 안의 주소(file://)
  const [eventImageUri, setEventImageUri] = useState(editingEvent?.imageUrl || null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const pickEventImage = async (source) => {
    try {
      const permission = source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (permission.status !== 'granted') {
        Alert.alert(
          '권한이 필요해요',
          source === 'camera' ? '설정에서 카메라 접근을 허용해주세요.' : '설정에서 사진 접근을 허용해주세요.'
        );
        return;
      }
      const options = { mediaTypes: ['images'], allowsEditing: true, aspect: [4, 3], quality: 0.5 };
      const result = source === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
      if (!result.canceled && result.assets?.[0]?.uri) {
        setEventImageUri(result.assets[0].uri);
      }
    } catch (error) {
      console.error('모임 사진 선택 실패:', error);
      Alert.alert('사진을 불러오지 못했어요', '다시 시도해주세요.');
    }
  };

  const handlePickEventImage = () => {
    Alert.alert('모임 사진', '모임 장소나 모임 분위기를 알 수 있는 사진을 넣어주세요.', [
      { text: '사진 찍기', onPress: () => pickEventImage('camera') },
      { text: '앨범에서 고르기', onPress: () => pickEventImage('library') },
      { text: '취소', style: 'cancel' },
    ]);
  };
  const [location, setLocation] = useState(editingEvent?.location || '');
  const [date, setDate] = useState(() => {
    if (editingEvent?.date) {
      return new Date(editingEvent.date);
    }
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow;
  });
  const [dateString, setDateString] = useState(() => {
    if (editingEvent?.date) {
      return editingEvent.date;
    }
    // 기본값: 내일 날짜
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    // 로컬 기준 YYYY-MM-DD (toISOString은 UTC로 바꿔 하루 밀릴 수 있다)
    const y = tomorrow.getFullYear();
    const m = String(tomorrow.getMonth() + 1).padStart(2, '0');
    const d = String(tomorrow.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  });
  const [time, setTime] = useState(() => {
    if (editingEvent?.time) {
      // 기존 시간 문자열을 Date 객체로 변환
      const [ampm, timeStr] = editingEvent.time.split(' ');
      const [hour, minute] = timeStr.split(':');
      const date = new Date();
      let hour24 = parseInt(hour);
      if (ampm === '오후' && hour24 !== 12) hour24 += 12;
      if (ampm === '오전' && hour24 === 12) hour24 = 0;
      date.setHours(hour24, parseInt(minute), 0, 0);
      return date;
    }
    // 기본값: 오전 9시
    const defaultTime = new Date();
    defaultTime.setHours(9, 0, 0, 0);
    return defaultTime;
  });
  const [timeString, setTimeString] = useState(() => {
    if (editingEvent?.time) {
      return editingEvent.time;
    }
    // 기본값: 오전 12시
    return '오전 12:00';
  });
  const [distance, setDistance] = useState(editingEvent?.distance || '');
  const [minPace, setMinPace] = useState(() => {
    if (editingEvent?.pace && editingEvent.pace.includes(' - ')) {
      return editingEvent.pace.split(' - ')[0];
    }
    return editingEvent?.minPace || '';
  });
  const [maxPace, setMaxPace] = useState(() => {
    if (editingEvent?.pace && editingEvent.pace.includes(' - ')) {
      return editingEvent.pace.split(' - ')[1];
    }
    return editingEvent?.maxPace || '';
  });
  const [difficulty, setDifficulty] = useState(editingEvent?.difficulty || '');
  const [isPublic, setIsPublic] = useState(editingEvent?.isPublic || true); // 기본값을 true로 변경
  const [hashtags, setHashtags] = useState(editingEvent?.hashtags || '');
  const [maxParticipants, setMaxParticipants] = useState(() => {
    if (editingEvent?.maxParticipants) {
      return editingEvent.maxParticipants.toString();
    }
    return '';
  });
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);

  // 시간 드롭다운(오전·오후 / 시 / 분 0·15·30·45) 선택 상태
  const [pickerAmpm, setPickerAmpm] = useState('오전');
  const [pickerHour, setPickerHour] = useState(9);
  const [pickerMinute, setPickerMinute] = useState(0);

  const openTimePicker = React.useCallback(() => {
    const h = time.getHours();
    setPickerAmpm(h >= 12 ? '오후' : '오전');
    setPickerHour(h % 12 || 12);
    setPickerMinute((Math.round(time.getMinutes() / 15) * 15) % 60);
    setShowTimePicker(true);
  }, [time]);

  const confirmTimeSelection = React.useCallback(() => {
    let hour24 = pickerHour % 12;
    if (pickerAmpm === '오후') hour24 += 12;
    const next = new Date(time);
    next.setHours(hour24, pickerMinute, 0, 0);
    setTime(next);
    setTimeString(`${pickerAmpm} ${pickerHour}:${String(pickerMinute).padStart(2, '0')}`);
    setShowTimePicker(false);
  }, [pickerAmpm, pickerHour, pickerMinute, time]);

  // 장소 선택 관련 상태
  const [selectedLocationType, setSelectedLocationType] = useState('');
  const [selectedLocation, setSelectedLocation] = useState('');
  // 초기값 null: GPS로 받아 설정, 실패 시 null 유지 → 오류 UI 표시
  const [selectedLocationData, setSelectedLocationData] = useState(null);
  const [isLocationInitialized, setIsLocationInitialized] = useState(false);
  const [isLocationLoading, setIsLocationLoading] = useState(true);
  const [showLocationDropdown, setShowLocationDropdown] = useState(false); // 드롭다운 표시 상태

  // 주소/장소명 검색 (도로명 주소를 입력해 지도를 해당 위치로 이동)
  const [locationQuery, setLocationQuery] = useState('');
  const [locationResults, setLocationResults] = useState([]);
  const [isSearchingLocation, setIsSearchingLocation] = useState(false);
  const [locationSearchError, setLocationSearchError] = useState('');

  // 모달 오버레이 페이드 애니메이션
  const datePickerModalBackdropOpacity = useRef(new Animated.Value(0)).current;
  const timePickerModalBackdropOpacity = useRef(new Animated.Value(0)).current;
  
  // 커스텀 마커 관련 상태
  const [customLocation, setCustomLocation] = useState('');
  const [hasCustomMarker, setHasCustomMarker] = useState(false);
  const [customMarkerCoords, setCustomMarkerCoords] = useState(null);
  
  // GPS 권한 상태 (안내 문구 노출용)
  const [isGpsPermissionGranted, setIsGpsPermissionGranted] = useState(false);
  const inlineMapRef = useRef(null);
  const hasUserSelectedLocationRef = useRef(false);
  // 현재 지도 중심 좌표 (장소명 검색 시 가까운 결과를 우선 정렬하는 기준)
  const mapCenterRef = useRef(null);
  
  const scrollViewRef = useRef(null);
  const titleInputRef = useRef(null);
  const customLocationInputRef = useRef(null);
  const [inputLayout, setInputLayout] = useState(null);
  const [customLocationInputLayout, setCustomLocationInputLayout] = useState(null);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  const restrictedDescriptionPatterns = [
    {
      type: '운동 지도 행태',
      regex: /(운동\s*지도\s*행태|운동지도행태|개인\s*레슨|레슨\s*제공|pt\s*제공|트레이닝\s*지도|코칭\s*제공)/i,
    },
    {
      type: '금전 요구',
      regex: /(금전\s*요구|현금\s*요구|돈\s*요구|입금\s*요청|송금\s*요청|계좌\s*이체|수강료|레슨비|유료\s*지도|별도\s*비용)/i,
    },
  ];

  const getRestrictedDescriptionType = (text) => {
    if (!text || !text.trim()) {
      return null;
    }

    const matchedPattern = restrictedDescriptionPatterns.find(({ regex }) => regex.test(text));
    return matchedPattern?.type || null;
  };

  // 사용자 프로필 정보 가져오기
  useEffect(() => {
    const fetchUserProfile = async () => {
      if (user?.uid) {
        try {
          const profile = await firestoreService.getUserProfile(user.uid);
          
          if (profile) {
            setUserProfile(profile);
          } else {
            console.error('❌ 사용자 프로필 로드 실패 - profile이 null');
          }
        } catch (error) {
          console.error('❌ 사용자 프로필 로드 실패:', error);
        }
      } else {
      }
    };

    fetchUserProfile();
  }, [user?.uid]);

  // 지도 초기화: GPS 권한 요청 후 현재 위치로 초기값 설정
  useEffect(() => {
    const initializeMapLocationState = async () => {
      // 편집 모드이거나 이미 초기화된 경우 스킵
      if (editingEvent || isLocationInitialized) {
        setIsLocationLoading(false);
        return;
      }

      setIsLocationLoading(true);
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        const granted = status === 'granted';
        setIsGpsPermissionGranted(granted);

        if (granted) {
          try {
            const pos = await Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.Balanced,
            });
            // 사용자가 검색으로 직접 선택하지 않은 경우에만 GPS 위치로 초기화
            if (!hasUserSelectedLocationRef.current) {
              setSelectedLocationData({
                name: '',
                lat: pos.coords.latitude,
                lng: pos.coords.longitude,
                address: '',
              });
            }
          } catch (gpsError) {
            console.log('GPS 현재 위치 획득 실패:', gpsError);
            setSelectedLocationData(null);
          }
        } else {
          setSelectedLocationData(null);
        }
      } catch (error) {
        console.log('위치 권한 상태 확인 실패:', error);
        setIsGpsPermissionGranted(false);
        setSelectedLocationData(null);
      }

      setIsLocationInitialized(true);
      setIsLocationLoading(false);
    };

    initializeMapLocationState();
  }, [editingEvent, isLocationInitialized]);



  useEffect(() => {
    const keyboardDidShow = Keyboard.addListener('keyboardDidShow', (event) => {
      setKeyboardVisible(true);
  
      
      // 키보드가 나타나면 자동으로 스크롤
      if (scrollViewRef.current) {
        setTimeout(() => {
          if (currentStep === 1) {
            // 1단계: 모임 제목 입력칸으로 스크롤
            if (scrollViewRef.current) {
              scrollViewRef.current.scrollTo({
                y: 300,
                animated: true,
              });
            }
          } else if (currentStep === 2) {
            // 2단계: 현재 포커스된 입력칸 확인
            const focusedInput = customLocationInputRef.current?.isFocused();
            if (focusedInput && scrollViewRef.current) {
              // 상세 위치 입력칸이 포커스된 경우
              const keyboardHeight = event.endCoordinates.height;
              const scrollY = 550; // 더 큰 지도를 고려한 상세 위치 입력칸이 키보드 위에 잘 보이는 고정 위치
  
              scrollViewRef.current.scrollTo({
                y: scrollY,
                animated: true,
              });
            }
          }
        }, 100);
      }
    });
    
    const keyboardDidHide = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardVisible(false);
    });

    return () => {
      keyboardDidShow.remove();
      keyboardDidHide.remove();
    };
  }, [currentStep, hasCustomMarker]);

  // 편집 모드 초기화
  useEffect(() => {
    if (editingEvent) {
      // 편집 모드에서는 위치 초기화를 스킵하도록 플래그 설정
      setIsLocationInitialized(true);
      setIsLocationLoading(false);

      // 커스텀 마커 좌표를 기준으로 지도 위치 설정
      // 신형 이벤트는 customMarkerCoords 없이 coordinates(GeoPoint)만 저장되므로 폴백 처리
      let restoredCoords = null;
      if (editingEvent.customMarkerCoords) {
        restoredCoords = {
          lat: editingEvent.customMarkerCoords.lat ?? editingEvent.customMarkerCoords.latitude,
          lng: editingEvent.customMarkerCoords.lng ?? editingEvent.customMarkerCoords.longitude,
        };
      } else if (editingEvent.coordinates) {
        // GeoPoint: 접근자(latitude/longitude) 또는 직렬화(_lat/_long) 모두 지원
        restoredCoords = {
          lat: editingEvent.coordinates.latitude ?? editingEvent.coordinates._lat,
          lng: editingEvent.coordinates.longitude ?? editingEvent.coordinates._long,
        };
      }

      if (restoredCoords && restoredCoords.lat != null && restoredCoords.lng != null) {
        setCustomMarkerCoords(restoredCoords);
        setHasCustomMarker(true);

        // selectedLocationData를 마커 좌표로 설정 (지도 중심을 마커 위치로)
        setSelectedLocationData({
          name: editingEvent.location || '',
          lat: restoredCoords.lat,
          lng: restoredCoords.lng,
          address: '',
        });
      } else {
        // 좌표가 전혀 없는 경우 — 오류 UI로 위치 재지정 유도
        setSelectedLocationData(null);
      }

      // 장소명 복원
      if (editingEvent.location) {
        setSelectedLocation('custom');
      }

      // 상세 위치 설명 복원
      if (editingEvent.customLocation) {
        setCustomLocation(editingEvent.customLocation);
        setHasCustomMarker(true);
      }
    } else {
      // 편집 모드가 아닐 때는 위치 초기화 플래그 리셋
      setIsLocationInitialized(false);
    }
  }, [editingEvent]);

  // (제거됨) 마커 지정 시 자동으로 y:650으로 강제 스크롤하던 기능 —
  // 마커를 찍은 뒤 화면이 강제로 끌려내려가 수동 스크롤을 방해해서 삭제함.
  // 상세 위치 입력칸은 사용자가 직접 스크롤해서 접근.

  const eventTypes = [
    { name: '모닝러닝' },
    { name: '저녁러닝' },
    { name: 'LSD' },
    { name: '인터벌 훈련' },
    { name: '슬로우 조깅' },
    { name: '소셜 러닝' },
  ];

  // 고른 날짜·시간이 이미 지났는지 (형식을 읽을 수 없으면 막지 않는다)
  const isSelectedDateTimePast = () => {
    // 수정 모드에서 날짜·시간을 건드리지 않았다면 그대로 통과
    if (editingEvent && dateString === editingEvent.date && timeString === editingEvent.time) {
      return false;
    }
    const timeMatch = (timeString || '').match(/(오전|오후)\s*(\d+):(\d+)/);
    const [year, month, day] = (dateString || '').split('-').map(Number);
    if (!timeMatch || !year || !month || !day) return false;
    let hour = parseInt(timeMatch[2], 10);
    const minute = parseInt(timeMatch[3], 10);
    if (timeMatch[1] === '오후' && hour !== 12) hour += 12;
    if (timeMatch[1] === '오전' && hour === 12) hour = 0;
    return new Date(year, month - 1, day, hour, minute, 0, 0).getTime() < Date.now();
  };

  const difficulties = [
    { name: '초급', description: '편안한 페이스' },
    { name: '중급', description: '적당한 강도' },
    { name: '고급', description: '높은 강도' },
  ];


  // 장소 검색 함수
  // 지도 이동 함수 (네이티브 MapView animateToRegion)
  const moveMapToLocation = useCallback((lat, lng) => {
    inlineMapRef.current?.animateToRegion({
      latitude: lat,
      longitude: lng,
      latitudeDelta: 0.005,
      longitudeDelta: 0.005,
    }, 400);
  }, []);

  const moveToCurrentLocation = useCallback(async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      const granted = status === 'granted';
      setIsGpsPermissionGranted(granted);

      if (!granted) {
        Alert.alert('위치 권한 필요', '현재 위치 기능을 사용하려면 GPS 권한을 허용해주세요.');
        return;
      }

      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const { latitude, longitude } = pos.coords;

      // 검색으로 선택된 장소가 없는 경우 GPS 위치로 지도 초기값도 업데이트
      if (!hasUserSelectedLocationRef.current) {
        setSelectedLocationData({
          name: '',
          lat: latitude,
          lng: longitude,
          address: '',
        });
      } else {
        // 검색 장소가 있는 경우에는 지도 뷰만 이동
        moveMapToLocation(latitude, longitude);
      }
    } catch (error) {
      console.log('GPS 현재 위치 획득 실패:', error);
      Alert.alert('위치 오류', 'GPS 위치를 가져올 수 없습니다.');
    }
  }, [moveMapToLocation]);

  // 주소/장소명 검색 실행
  const handleLocationSearch = useCallback(async () => {
    const query = locationQuery.trim();
    if (!query) {
      return;
    }

    Keyboard.dismiss();
    setIsSearchingLocation(true);
    setLocationSearchError('');
    setShowLocationDropdown(true);

    try {
      const results = await kakaoPlacesService.searchPlaces(query, {
        center: mapCenterRef.current,
      });

      setLocationResults(results);

      if (results.length === 0) {
        setLocationSearchError('검색 결과가 없습니다. 도로명 주소나 장소 이름을 다시 확인해주세요.');
      }
    } catch (error) {
      console.log('장소 검색 실패:', error);
      setLocationResults([]);
      setLocationSearchError('검색에 실패했습니다. 네트워크 상태를 확인하고 다시 시도해주세요.');
    } finally {
      setIsSearchingLocation(false);
    }
  }, [locationQuery]);

  // 검색 결과 선택 → 기존 확정을 해제하고 그 위치로 지도 이동
  // (새 장소를 검색한 이상 이전 확정은 무효. 화면 밖에 마커가 남아 엉뚱한 좌표로 모임이
  //  만들어지는 것을 막는다. 확정은 사용자가 중앙 핀을 눌러 다시 해야 한다)
  const handleSelectSearchResult = useCallback((place) => {
    // GPS 초기화 로직이 검색으로 옮긴 위치를 덮어쓰지 않도록 표시
    hasUserSelectedLocationRef.current = true;
    mapCenterRef.current = { lat: place.lat, lng: place.lng };

    // 상세 위치 설명(customLocation) 텍스트는 일부러 지우지 않는다 —
    // 입력칸은 잠시 숨겨졌다가 다시 확정하면 쓰던 내용 그대로 되살아난다.
    setHasCustomMarker(false);
    setCustomMarkerCoords(null);

    setShowLocationDropdown(false);
    setLocationResults([]);
    setLocationSearchError('');
    setLocationQuery(place.roadAddress || place.name);
    Keyboard.dismiss();

    // 지도가 아직 마운트되지 않은 상태(GPS 실패·권한 거부)라면 검색 위치로 지도를 띄운다
    if (!selectedLocationData?.lat || !selectedLocationData?.lng) {
      setSelectedLocationData({
        name: place.name || '',
        lat: place.lat,
        lng: place.lng,
        address: place.roadAddress || place.jibunAddress || '',
      });
      return;
    }

    // 이미 지도가 떠 있으면 state 교체 없이 카메라만 이동 (지도 리마운트·마커 소실 방지)
    moveMapToLocation(place.lat, place.lng);
  }, [selectedLocationData, moveMapToLocation]);

  const handleClearLocationSearch = useCallback(() => {
    setLocationQuery('');
    setLocationResults([]);
    setLocationSearchError('');
    setShowLocationDropdown(false);
  }, []);

    const canProceed = () => {
    switch (currentStep) {
      // 모임 사진은 새로 만들 때 필수. 사진 기능 이전에 만든 모임을 수정할 때는 없어도 넘어간다
      case 1: return eventType && title.trim() && (eventImageUri || editingEvent);
      case 2: return hasCustomMarker && customLocation.trim() && dateString && timeString;
      case 3: return distance && minPace && maxPace && difficulty;
      case 4: return maxParticipants && parseInt(maxParticipants, 10) >= 2; // 최소 2명(호스트 포함)부터 설정
      default: return false;
    }
  };

  const handleNext = () => {
    if (currentStep === 1) {
      const restrictedType = getRestrictedDescriptionType(description);
      if (restrictedType) {
        Alert.alert(
          '⚠️ 경고',
          `모임설명에 ${restrictedType} 관련 내용이 포함되어 있습니다.\n해당 내용은 작성할 수 없습니다.`,
          [{ text: '확인', style: 'default' }]
        );
        return;
      }
    }

    // 2단계에서 지도 클릭 및 상세 위치 설명 필수 체크
    if (currentStep === 2) {
      if (!hasCustomMarker) {
        Alert.alert(
          '모임장소를 정해주세요',
          '지도를 움직여 원하는 모임 장소를 정하고 클릭해주세요.',
          [{ text: '확인', style: 'default' }]
        );
        return;
      }
      
      if (!customLocation.trim()) {
        Alert.alert(
          '상세 위치 설명을 입력해주세요',
          '지도에 표시한 빨간 마커의 구체적인 위치를 설명해주세요.',
          [{ text: '확인', style: 'default' }]
        );
        return;
      }
      if (isSelectedDateTimePast()) {
        Alert.alert(
          '이미 지난 시간이에요',
          '모임 날짜와 시간을 지금 이후로 다시 정해주세요.',
          [{ text: '확인', style: 'default' }]
        );
        return;
      }
    }
    
    if (canProceed()) {
      if (currentStep < 4) {
        setCurrentStep(currentStep + 1);
      } else {
        handleCreateEvent();
      }
    } else {
      // 다른 단계에서도 유효성 검사 실패 시 얼러트 표시
      if (currentStep === 1) {
        Alert.alert(
          '⚠️ 입력 필요',
          '러닝 유형과 모임 제목을 입력해주세요.',
          [{ text: '확인', style: 'default' }]
        );
      } else if (currentStep === 3) {
        Alert.alert(
          '⚠️ 입력 필요',
          '거리, 페이스, 난이도를 모두 입력해주세요.',
          [{ text: '확인', style: 'default' }]
        );
      } else if (currentStep === 4) {
        Alert.alert(
          '⚠️ 입력 필요',
          '최대 참여 인원을 입력해주세요. (최소 2명)',
          [{ text: '확인', style: 'default' }]
        );
      }
    }
  };

  const handleBack = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1);
    } else {
      onClose();
    }
  };

  // 저장하는 동안(사진 업로드 포함) 버튼을 다시 누르지 못하게 막는다
  const handleCreateEvent = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await submitEvent();
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitEvent = async () => {

    // 현재 사용자의 프로필 정보를 직접 가져오기
    let currentUserProfileData = null;
    try {
      const db = getFirestore();
      const userRef = doc(db, 'users', user.uid);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        currentUserProfileData = userSnap.data();
      }
    } catch (error) {
      console.error('❌ 현재 사용자 프로필 데이터 가져오기 실패:', error);
    }

    // 사용자 프로필에서 닉네임과 이미지 가져오기
    const organizerName = currentUserProfileData?.profile?.nickname || user?.displayName || userProfile?.profile?.nickname || user?.email?.split('@')[0] || '나';
    const organizerImageCandidates = [
      currentUserProfileData?.profileImage,
      currentUserProfileData?.profile?.profileImage,
      user?.photoURL,
      userProfile?.profileImage,
      userProfile?.profile?.profileImage
    ];
    let organizerImage = organizerImageCandidates.find(
      (url) => typeof url === 'string' && (url.startsWith('http') || url.startsWith('file://'))
    ) || null;
    
    // 이미지가 로컬 파일 경로인 경우 Firebase Storage에 업로드
    if (organizerImage && organizerImage.startsWith('file://')) {
      try {
        const imageFile = {
          uri: organizerImage,
          name: 'profile.jpg',
          type: 'image/jpeg'
        };
        
        const uploadResult = await storageService.uploadProfileImage(user.uid, imageFile);
        if (uploadResult.success) {
          organizerImage = uploadResult.url;
        } else {
          console.error('❌ 이미지 업로드 실패:', uploadResult.error);
          // 업로드 실패 시 기존 이미지 사용
        }
      } catch (error) {
        console.error('❌ 이미지 업로드 중 오류:', error);
        // 오류 발생 시 기존 이미지 사용
      }
    }
    
    // 최종 값 설정
    const finalOrganizerName = organizerName;
    const finalOrganizerImage = organizerImage;

    // 모임 카드와 프로필 화면의 이미지 소스 불일치를 막기 위해 사용자 프로필에도 동기화
    if (typeof finalOrganizerImage === 'string' && finalOrganizerImage.startsWith('http')) {
      try {
        await updateUserProfile({ profileImage: finalOrganizerImage });
      } catch (profileSyncError) {
        console.warn('⚠️ organizerImage 프로필 동기화 실패:', profileSyncError?.message || profileSyncError);
      }
    }
    
    
    // location 필드 검증 및 설정
    // hasCustomMarker와 customLocation이 있으면 location은 선택 사항
    let finalLocation = location && location.trim() ? location.trim() : (selectedLocationData?.name || '');
    
    // 장소 검색 없이 지도에서 직접 위치를 설정한 경우
    if (!finalLocation && hasCustomMarker && customMarkerCoords) {
      // customLocation을 location으로 사용하거나, 기본값 설정
      finalLocation = customLocation.trim() || '지도에서 선택한 위치';
    }
    
    // 최종 검증: hasCustomMarker와 customLocation이 필수
    if (!hasCustomMarker || !customMarkerCoords) {
      Alert.alert('모임장소를 정해주세요', '지도를 움직여 원하는 모임 장소를 정하고 클릭해주세요.');
      return;
    }
    
    if (!customLocation.trim()) {
      Alert.alert('상세 위치 설명을 입력해주세요', '지도에 표시한 빨간 마커의 구체적인 위치를 설명해주세요.');
      return;
    }

    // 디버깅: 저장 전 데이터 확인
    console.log('📝 모임 생성 데이터 확인:', {
      location: finalLocation,
      locationState: location,
      selectedLocationData: selectedLocationData,
      customMarkerCoords: customMarkerCoords,
      customLocation: customLocation
    });
    
    const newEvent = {
      type: eventType,
      title: title.trim(),
      description: description.trim() || null, // 모임설명 추가
      location: finalLocation, // 검색으로 선택한 장소명 사용
      date: dateString,
      time: timeString,
      distance,
      pace: `${minPace} - ${maxPace}`,
      difficulty,
      isPublic,
      hashtags: hashtags.trim(),
      maxParticipants: maxParticipants ? parseInt(maxParticipants) : null,
      customMarkerCoords: customMarkerCoords, // 커스텀 마커 좌표 추가
      customLocation: customLocation.trim() || null, // 사용자가 입력한 상세 위치 설명
      organizer: finalOrganizerName, // 실제 사용자 정보를 호스트로 설정
      organizerImage: finalOrganizerImage, // 생성자 프로필 이미지 추가
      createdBy: user?.uid, // 모임 생성자 UID 추가
      // 새로 고른 사진만 넘긴다 (기존 사진 주소 그대로면 올릴 것이 없음)
      localImageUri: eventImageUri && !eventImageUri.startsWith('http') ? eventImageUri : null,
    };

    console.log('📤 onEventCreated 호출, location:', newEvent.location);
    
    // 모임 장소 기록 저장 (마이 대시보드용)
    if (user?.uid && finalLocation) {
      recordMeetingLocation(user.uid, {
        location: finalLocation,
        customLocation: customLocation.trim() || null
      }).catch(error => {
        console.warn('⚠️ 모임 장소 기록 저장 실패:', error);
      });
    }
    
    await onEventCreated(newEvent);
  };

  // 로컬 시간대 기준 YYYY-MM-DD (toISOString의 UTC 변환으로 날짜가 하루 밀리는 문제 방지)
  const toLocalDateString = (d) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const toDisplayTimeString = (d) => {
    const hours = d.getHours();
    const minutes = d.getMinutes();
    const ampm = hours >= 12 ? '오후' : '오전';
    const displayHours = hours % 12 || 12;
    return `${ampm} ${displayHours}:${minutes.toString().padStart(2, '0')}`;
  };

  // 스크롤 중에는 작업용 값(date/time)만 갱신하고, 확정은 '확인'에서 처리 → '취소' 시 되돌릴 수 있게
  const handleDateChange = React.useCallback((event, selectedDate) => {
    // Android는 네이티브 다이얼로그라 onChange에서 직접 닫는다 (확인/취소 버튼 없음)
    if (Platform.OS === 'android') {
      setShowDatePicker(false);
      if (event?.type === 'dismissed') return;
    }
    if (selectedDate) {
      setDate(selectedDate);
      // 로컬 기준 날짜 (toISOString은 UTC로 바꿔 하루 밀릴 수 있다)
      setDateString(toLocalDateString(selectedDate));
    }
  }, []);

  const handleDatePickerConfirm = React.useCallback(() => {
    setShowDatePicker(false);
  }, []);

  const handleDatePickerCancel = React.useCallback(() => {
    setShowDatePicker(false);
  }, []);

  const handleTimeChange = React.useCallback((event, selectedTime) => {
    if (Platform.OS === 'android') {
      setShowTimePicker(false);
      if (event?.type === 'dismissed') return;
    }
    if (selectedTime) {
      let finalTime = selectedTime;
      // Android 기본 시계 다이얼로그는 minuteInterval을 지원하지 않으므로 15분 단위로 스냅
      if (Platform.OS === 'android') {
        const snapped = new Date(selectedTime);
        let rounded = Math.round(snapped.getMinutes() / 15) * 15;
        if (rounded === 60) { snapped.setHours(snapped.getHours() + 1); rounded = 0; }
        snapped.setMinutes(rounded);
        snapped.setSeconds(0);
        finalTime = snapped;
      }
      setTime(finalTime);
      const hours = finalTime.getHours();
      const minutes = finalTime.getMinutes();
      const ampm = hours >= 12 ? '오후' : '오전';
      const displayHours = hours % 12 || 12;
      const formattedTime = `${ampm} ${displayHours}:${minutes.toString().padStart(2, '0')}`;
      setTimeString(formattedTime);
    }
  }, []);

  const handleTimePickerConfirm = React.useCallback(() => {
    setShowTimePicker(false);
  }, []);

  const handleTimePickerCancel = React.useCallback(() => {
    setShowTimePicker(false);
  }, []);

  const formatTime = (timeString) => {
    return timeString || '시간 선택';
  };

  const formatPaceInput = (value, previousValue) => {
    // 사용자가 삭제하고 있는지 확인 (이전 값보다 길이가 짧아졌는지)
    const isDeleting = previousValue && value.length < previousValue.length;
    
    // 숫자만 추출
    const numbers = value.replace(/[^0-9]/g, '');
    
    if (numbers.length === 0) return '';
    
    // 5자리 이상 숫자는 입력 제한 (비현실적인 페이스)
    if (numbers.length >= 5) {
      return previousValue || '';
    }
    
    // 6001 이상의 숫자는 입력 제한 (100분 1초 이상은 비현실적)
    const numericValue = parseInt(numbers);
    if (numericValue >= 6001) {
      return previousValue || '';
    }
    
    // 이미 올바른 포맷팅된 형태라면 그대로 반환 (예: 5'30", 10'15")
    if (/^\d+'\d+"$/.test(value)) {
      return value;
    }
    
    // 삭제 중인 경우 자동 포맷팅 방지
    if (isDeleting) {
      // 사용자가 의도적으로 삭제하고 있으므로 현재 값을 그대로 반환
      return value;
    }
    
    // 3자리 또는 4자리 숫자인 경우에만 자동 포맷팅
    if (numbers.length === 3) {
      // 540 -> 5'40"
      const minutes = numbers.charAt(0);
      const seconds = numbers.slice(1);
      
      // 초가 59를 초과하면 59로 제한
      const secondsNum = parseInt(seconds);
      const validSeconds = secondsNum > 59 ? '59' : seconds.padStart(2, '0');
      
      return `${minutes}'${validSeconds}"`;
    } else if (numbers.length === 4) {
      // 1010 -> 10'10"
      const minutes = numbers.slice(0, 2);
      const seconds = numbers.slice(2);
      
      // 분이 99를 초과하면 99로 제한
      const minutesNum = parseInt(minutes);
      const validMinutes = minutesNum > 99 ? '99' : minutes;
      
      // 초가 59를 초과하면 59로 제한
      const secondsNum = parseInt(seconds);
      const validSeconds = secondsNum > 59 ? '59' : seconds.padStart(2, '0');
      
      return `${validMinutes}'${validSeconds}"`;
    }
    
    // 그 외의 경우는 원본 반환
    return value;
  };

  // 페이스를 초 단위로 변환하는 함수
  const paceToSeconds = (pace) => {
    if (!pace || !pace.includes("'") || !pace.includes('"')) return 0;
    
    const match = pace.match(/(\d+)'(\d+)"/);
    if (!match) return 0;
    
    const minutes = parseInt(match[1]);
    const seconds = parseInt(match[2]);
    return minutes * 60 + seconds;
  };

  // 페이스 유효성 검사 함수
  const validatePaces = (minPaceValue, maxPaceValue) => {
    if (!minPaceValue || !maxPaceValue) return true; // 둘 중 하나라도 비어있으면 검사하지 않음
    
    const minSeconds = paceToSeconds(minPaceValue);
    const maxSeconds = paceToSeconds(maxPaceValue);
    
    if (minSeconds > 0 && maxSeconds > 0 && minSeconds > maxSeconds) {
      Alert.alert(
        '페이스 입력 오류',
        '가장 빠른 페이스는 가장 느린 페이스보다 빨라야 합니다.\n(더 작은 숫자가 더 빠른 페이스입니다)',
        [{ text: '확인' }]
      );
      return false;
    }
    return true;
  };

  const handleMinPaceChange = (value) => {
    const formatted = formatPaceInput(value, minPace);
    setMinPace(formatted);
    
    // 포맷팅이 완료된 경우에만 유효성 검사
    if (formatted.includes("'") && formatted.includes('"')) {
      validatePaces(formatted, maxPace);
    }
  };

  const handleMaxPaceChange = (value) => {
    const formatted = formatPaceInput(value, maxPace);
    setMaxPace(formatted);
    
    // 포맷팅이 완료된 경우에만 유효성 검사
    if (formatted.includes("'") && formatted.includes('"')) {
      validatePaces(minPace, formatted);
    }
  };

  // 커스텀 마커 변경 핸들러
  const handleCommitCoord = useCallback((latitude, longitude) => {
    setHasCustomMarker(true);
    setCustomMarkerCoords({ lat: latitude, lng: longitude });
  }, []);

  // 지도에 넘길 마커 좌표 ({lat,lng} → {latitude,longitude})
  const markerCoordForMap = useMemo(() => {
    if (!hasCustomMarker || !customMarkerCoords) return null;
    return { latitude: customMarkerCoords.lat, longitude: customMarkerCoords.lng };
  }, [hasCustomMarker, customMarkerCoords]);

  // 검색 결과 한 줄 렌더링
  const renderLocationSearchResult = (place) => (
    <TouchableOpacity
      key={place.id}
      style={styles.locationResultItem}
      onPress={() => handleSelectSearchResult(place)}
      activeOpacity={0.7}
    >
      <Ionicons
        name={place.source === 'address' ? 'map-outline' : 'location-outline'}
        size={18}
        color={colors.PRIMARY}
        style={styles.locationResultIcon}
      />
      <View style={styles.locationResultTextGroup}>
        <Text style={styles.locationResultName} numberOfLines={1}>
          {place.name}
        </Text>
        {!!(place.roadAddress || place.jibunAddress) && (
          <Text style={styles.locationResultAddress} numberOfLines={1}>
            {place.roadAddress || place.jibunAddress}
          </Text>
        )}
      </View>
    </TouchableOpacity>
  );

  // 장소 선택 렌더링 (인라인 드롭다운 방식)
  const renderLocationSelection = () => (
    <View>
      {renderLabel('모임 장소', { required: true, hint: '지도를 움직여 핀을 맞추고 눌러주세요' })}

      {/* 주소·장소명 검색 — 입력한 위치로 지도를 이동시킨다 */}
      <View style={[styles.locationSearchContainer, { marginTop: 0 }]}>
        <Ionicons name="search" size={18} color={colors.TEXT_SECONDARY} />
        <TextInput
          style={[
            styles.locationSearchInput,
            Platform.OS === 'android' && styles.locationSearchInputAndroid,
          ]}
          value={locationQuery}
          onChangeText={setLocationQuery}
          placeholder="도로명 주소 또는 장소 이름 검색"
          placeholderTextColor={colors.TEXT_SECONDARY}
          returnKeyType="search"
          onSubmitEditing={handleLocationSearch}
          autoCorrect={false}
          autoCapitalize="none"
        />
        {locationQuery.length > 0 && (
          <TouchableOpacity onPress={handleClearLocationSearch} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="close-circle" size={18} color={colors.TEXT_SECONDARY} />
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={[styles.locationSearchButton, !locationQuery.trim() && styles.locationSearchButtonDisabled]}
          onPress={handleLocationSearch}
          disabled={!locationQuery.trim() || isSearchingLocation}
          activeOpacity={0.8}
        >
          {isSearchingLocation ? (
            <ActivityIndicator size="small" color={colors.ON_PRIMARY} />
          ) : (
            <Text style={styles.locationSearchButtonText}>검색</Text>
          )}
        </TouchableOpacity>
      </View>

      {/* 검색 결과 목록 */}
      {showLocationDropdown && !isSearchingLocation && (
        <View style={styles.locationResultsContainer}>
          {locationResults.length > 0
            ? locationResults.map(renderLocationSearchResult)
            : !!locationSearchError && (
                <Text style={styles.locationResultEmptyText}>{locationSearchError}</Text>
              )}
        </View>
      )}

      {/* 지도 - 상태 변경 격리 */}
      <View style={styles.selectedLocationSection}>
        {memoizedInlineMap}

        {/* 상세 위치 입력칸 — 장소를 확정하면 나타난다 */}
        {hasCustomMarker && (
          <View>
            {renderLabel('상세 위치 설명', { required: true })}
            <TextInput
              ref={customLocationInputRef}
              style={[fs.input, fs.inputTwoLines, focusedField === 'customLocation' && fs.inputFocused]}
              value={customLocation}
              onChangeText={(text) => {
                setCustomLocation(text);
              }}
              placeholder="예: 뚝섬한강공원 2번 출입구 근처"
              placeholderTextColor={colors.TEXT_SECONDARY}
              returnKeyType="done"
              blurOnSubmit={true}
              multiline={true}
              numberOfLines={2}
              onBlur={() => setFocusedField(null)}
              onFocus={() => {
                setFocusedField('customLocation');
                // 키보드가 나타나면 자동으로 스크롤
                if (scrollViewRef.current) {
                  setTimeout(() => {
                    // 상세 위치 입력칸이 키보드 위에 보이도록 스크롤
                    const scrollY = 450; // 더 큰 지도를 고려한 상세 위치 입력칸이 키보드 위에 잘 보이는 위치
                    if (scrollViewRef.current) {
                      scrollViewRef.current.scrollTo({
                        y: scrollY,
                        animated: true,
                      });
                    }
                  }, 300); // 키보드 애니메이션 후 스크롤
                }
              }}
              onLayout={(event) => {
                const layout = event.nativeEvent.layout;
                setCustomLocationInputLayout(layout);
              }}
            />
            <Text style={fs.hint}>
              지도에 표시한 빨간 마커의 구체적인 위치를 설명해주세요
            </Text>
          </View>
        )}
      </View>
    </View>
  );

  // 모달 애니메이션 효과
  useEffect(() => {
    if (showDatePicker) {
      Animated.timing(datePickerModalBackdropOpacity, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }).start();
    } else {
      Animated.timing(datePickerModalBackdropOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start();
    }
  }, [showDatePicker, datePickerModalBackdropOpacity]);

  useEffect(() => {
    if (showTimePicker) {
      Animated.timing(timePickerModalBackdropOpacity, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }).start();
    } else {
      Animated.timing(timePickerModalBackdropOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start();
    }
  }, [showTimePicker, timePickerModalBackdropOpacity]);

  // 드롭다운 외부 클릭 시 닫기
  useEffect(() => {
    const handleOutsideClick = () => {
      if (showLocationDropdown) {
        setShowLocationDropdown(false);
      }
    };
    
    // 키보드 이벤트 처리
    const keyboardDidShow = Keyboard.addListener('keyboardDidShow', handleOutsideClick);
    const keyboardDidHide = Keyboard.addListener('keyboardDidHide', () => {
      // 키보드가 사라질 때 WebView가 다시 로드되는 것을 방지하기 위한 처리
      // 상태는 그대로 유지
    });
    
    return () => {
      keyboardDidShow.remove();
      keyboardDidHide.remove();
    };
  }, [showLocationDropdown]);

  // 인라인 지도 컴포넌트는 모듈 스코프의 InlineMapComponent 사용
  // (컴포넌트 함수 안에서 정의하면 렌더마다 새 타입이 생겨 지도가 통째로 리마운트된다)

  // 인라인 지도 컴포넌트 메모이제이션
  const memoizedInlineMap = useMemo(() => {
    // 로딩 중
    if (isLocationLoading) {
      return (
        <View style={styles.locationErrorContainer}>
          <Ionicons name="locate-outline" size={32} color={colors.TEXT_SECONDARY} />
          <Text style={styles.locationLoadingText}>현재 위치를 불러오는 중...</Text>
        </View>
      );
    }

    // 위치 데이터 없음 (GPS 실패 또는 권한 거부)
    if (!selectedLocationData || !selectedLocationData.lat || !selectedLocationData.lng) {
      return (
        <View style={styles.locationErrorContainer}>
          <Ionicons name="warning-outline" size={32} color="#FF4444" />
          <Text style={styles.locationErrorTitle}>위치 오류</Text>
          <Text style={styles.locationErrorText}>
            GPS 위치를 가져올 수 없습니다.{'\n'}
            위 검색창에 주소를 입력하거나 위치 권한을 허용해주세요.
          </Text>
        </View>
      );
    }

    return (
      <InlineMapComponent
        key={`map-${selectedLocationData.id || selectedLocationData.name || 'custom'}-${selectedLocationData.lat}-${selectedLocationData.lng}`}
        selectedLocation={selectedLocationData}
        markerCoord={markerCoordForMap}
        onCommitCoord={handleCommitCoord}
        inlineMapRef={inlineMapRef}
        onCurrentLocationPress={moveToCurrentLocation}
        mapCenterRef={mapCenterRef}
      />
    );
  }, [selectedLocationData, markerCoordForMap, handleCommitCoord, moveToCurrentLocation, isLocationLoading, styles, colors]);

  // 항목 라벨: 왼쪽에 이름(+필수), 오른쪽에 짧은 안내
  const renderLabel = (text, { required = false, hint = null, first = false } = {}) => (
    <View style={[fs.labelRow, first && { marginTop: 0 }]}>
      <Text style={fs.label}>
        {text}
        {required && <Text style={fs.required}> 필수</Text>}
      </Text>
      {!!hint && <Text style={fs.labelHint} numberOfLines={1}>{hint}</Text>}
    </View>
  );

  // 빠른 날짜 칩: 오늘 / 내일 / 이번 토요일 (오늘이 토요일이면 '다음 토요일')
  const getQuickDateOptions = () => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    const daysToSaturday = (6 - today.getDay() + 7) % 7;
    const saturday = new Date(today);
    saturday.setDate(today.getDate() + (daysToSaturday === 0 ? 7 : daysToSaturday));
    return [
      { label: '오늘', date: today },
      { label: '내일', date: tomorrow },
      { label: daysToSaturday === 0 ? '다음 토요일' : '이번 토요일', date: saturday },
    ];
  };

  const handleQuickDateSelect = (selected) => {
    setDate(new Date(selected));
    setDateString(toLocalDateString(selected));
  };

  // 날짜 타일에는 '오늘/내일' 대신 실제 날짜를 보여준다 (칩이 이미 오늘/내일을 표시)
  const formatDateTile = (value) => {
    if (!value) return '날짜 선택';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return value;
    return `${parsed.getMonth() + 1}월 ${parsed.getDate()}일 (${['일', '월', '화', '수', '목', '금', '토'][parsed.getDay()]})`;
  };

  const renderStep1 = () => (
    <View>
      <Text style={fs.question}>어떤 러닝을 계획하고 있나요?</Text>

      <View style={fs.chips}>
        {eventTypes.map((type) => {
          const selected = eventType === type.name;
          return (
            <TouchableOpacity
              key={type.name}
              style={[fs.chip, selected && fs.chipOn]}
              onPress={() => setEventType(type.name)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
            >
              <Text style={[fs.chipText, selected && fs.chipTextOn]}>{type.name}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {renderLabel('모임 사진', { required: true, hint: '목록과 상세에 보여요' })}
      <TouchableOpacity
        style={[fs.photoBox, eventImageUri && fs.photoBoxFilled]}
        onPress={handlePickEventImage}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={eventImageUri ? '모임 사진 바꾸기' : '모임 사진 넣기'}
      >
        {eventImageUri ? (
          <>
            <Image source={{ uri: eventImageUri }} style={styles.eventImagePreview} resizeMode="cover" />
            <View style={styles.eventImageChangeBadge}>
              <Ionicons name="camera" size={14} color="#FFFFFF" />
              <Text style={styles.eventImageChangeText}>사진 바꾸기</Text>
            </View>
          </>
        ) : (
          <>
            <Ionicons
              name="image-outline"
              size={26}
              color={isDark ? colors.PRIMARY : colors.TEXT_SECONDARY_STRONG}
            />
            <Text style={fs.photoTitle}>사진 넣기</Text>
            <Text style={fs.photoSub}>모임 장소나 분위기가 보이는 사진</Text>
          </>
        )}
      </TouchableOpacity>

      {renderLabel('모임 제목', { required: true, hint: `${title.length}/${TITLE_MAX_LENGTH}` })}
      <TextInput
        ref={titleInputRef}
        style={[fs.input, focusedField === 'title' && fs.inputFocused]}
        value={title}
        onChangeText={setTitle}
        placeholder="예: 여의도 한강 5K 새벽런"
        placeholderTextColor={colors.TEXT_SECONDARY}
        maxLength={TITLE_MAX_LENGTH}
        returnKeyType="done"
        blurOnSubmit={true}
        onFocus={() => setFocusedField('title')}
        onBlur={() => setFocusedField(null)}
        onLayout={(event) => {
          setInputLayout(event.nativeEvent.layout);
        }}
      />

      {renderLabel('모임 설명', { hint: '선택' })}
      <TextInput
        style={[fs.input, fs.inputMultiline, focusedField === 'description' && fs.inputFocused]}
        value={description}
        onChangeText={setDescription}
        placeholder="코스, 준비물, 분위기를 알려주세요"
        placeholderTextColor={colors.TEXT_SECONDARY}
        multiline={true}
        numberOfLines={4}
        returnKeyType="default"
        blurOnSubmit={false}
        onFocus={() => setFocusedField('description')}
        onBlur={() => setFocusedField(null)}
      />
    </View>
  );

  const renderStep2 = () => (
    <View>
      <Text style={fs.question}>언제, 어디서 만날까요?</Text>

      {/* 빠른 날짜 선택 */}
      <View style={fs.chips}>
        {getQuickDateOptions().map((option) => {
          const selected = dateString === toLocalDateString(option.date);
          return (
            <TouchableOpacity
              key={option.label}
              style={[fs.chip, selected && fs.chipOn]}
              onPress={() => handleQuickDateSelect(option.date)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
            >
              <Text style={[fs.chipText, selected && fs.chipTextOn]}>{option.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={fs.tiles}>
        <TouchableOpacity
          style={fs.tile}
          onPress={() => setShowDatePicker(true)}
          accessibilityRole="button"
          accessibilityLabel={`날짜 ${formatDateTile(dateString)}`}
        >
          <Text style={fs.tileLabel}>날짜</Text>
          <Text style={fs.tileValue} numberOfLines={1}>{formatDateTile(dateString)}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={fs.tile}
          onPress={openTimePicker}
          accessibilityRole="button"
          accessibilityLabel={`시간 ${formatTime(timeString)}`}
        >
          <Text style={fs.tileLabel}>시간</Text>
          <Text style={fs.tileValue} numberOfLines={1}>{formatTime(timeString)}</Text>
        </TouchableOpacity>
      </View>

      {renderLocationSelection()}

      {/* 날짜 선택기 */}
      {showDatePicker && (
        Platform.OS === 'android' ? (
          <DateTimePicker
            value={date}
            mode="date"
            display="default"
            onChange={handleDateChange}
            minimumDate={new Date()}
          />
        ) : (
        <Modal visible={showDatePicker} transparent animationType="none">
          <View style={styles.datePickerModalOverlay}>
            <Animated.View
              style={[
                styles.datePickerModalBackdrop,
                {
                  opacity: datePickerModalBackdropOpacity,
                },
              ]}
            />
            <View style={styles.datePickerContainer}>
              <View style={styles.datePickerHeader}>
                <TouchableOpacity onPress={handleDatePickerCancel}>
                  <Text style={styles.datePickerCancelText}>취소</Text>
                </TouchableOpacity>
                <Text style={styles.datePickerTitle}>날짜 선택</Text>
                <TouchableOpacity onPress={handleDatePickerConfirm}>
                  <Text style={styles.datePickerConfirmText}>확인</Text>
                </TouchableOpacity>
              </View>
              <DateTimePicker
                value={date}
                mode="date"
                display="spinner"
                onChange={handleDateChange}
                minimumDate={new Date()}
                textColor="#ffffff"
                style={styles.dateTimePicker}
                locale="ko-KR"
              />
            </View>
          </View>
        </Modal>
        )
      )}

      {/* 시간 선택 모달 */}
      {showTimePicker && (
        <Modal visible={showTimePicker} transparent animationType="fade">
          <View style={styles.datePickerModalOverlay}>
            <TouchableOpacity
              style={StyleSheet.absoluteFill}
              activeOpacity={1}
              onPress={() => setShowTimePicker(false)}
            />
            <View style={styles.datePickerContainer}>
              <View style={styles.datePickerHeader}>
                <TouchableOpacity onPress={() => setShowTimePicker(false)}>
                  <Text style={styles.datePickerCancelText}>취소</Text>
                </TouchableOpacity>
                <Text style={styles.datePickerTitle}>시간 선택</Text>
                <TouchableOpacity onPress={confirmTimeSelection}>
                  <Text style={styles.datePickerConfirmText}>확인</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.timeDropdownRow}>
                <Picker
                  selectedValue={pickerAmpm}
                  onValueChange={setPickerAmpm}
                  style={[styles.timeDropdown, { color: colors.TEXT }]}
                  dropdownIconColor={colors.TEXT}
                  itemStyle={{ color: colors.TEXT }}
                >
                  <Picker.Item label="오전" value="오전" color={colors.TEXT} />
                  <Picker.Item label="오후" value="오후" color={colors.TEXT} />
                </Picker>
                <Picker
                  selectedValue={pickerHour}
                  onValueChange={setPickerHour}
                  style={[styles.timeDropdown, { color: colors.TEXT }]}
                  dropdownIconColor={colors.TEXT}
                  itemStyle={{ color: colors.TEXT }}
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
                    <Picker.Item key={h} label={`${h}시`} value={h} color={colors.TEXT} />
                  ))}
                </Picker>
                <Picker
                  selectedValue={pickerMinute}
                  onValueChange={setPickerMinute}
                  style={[styles.timeDropdown, { color: colors.TEXT }]}
                  dropdownIconColor={colors.TEXT}
                  itemStyle={{ color: colors.TEXT }}
                >
                  {[0, 15, 30, 45].map((m) => (
                    <Picker.Item key={m} label={`${String(m).padStart(2, '0')}분`} value={m} color={colors.TEXT} />
                  ))}
                </Picker>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );

  const renderStep3 = () => (
    <View>
      <Text style={fs.question}>어떻게 달릴 예정인가요?</Text>

      {renderLabel('거리', { required: true, first: true })}
      <View style={[fs.unitField, focusedField === 'distance' && fs.inputFocused]}>
        <TextInput
          style={fs.unitInput}
          value={distance}
          onChangeText={setDistance}
          placeholder="예: 5"
          placeholderTextColor={colors.TEXT_SECONDARY}
          keyboardType="numeric"
          returnKeyType="done"
          blurOnSubmit={true}
          onFocus={() => setFocusedField('distance')}
          onBlur={() => setFocusedField(null)}
          accessibilityLabel="거리 (킬로미터)"
        />
        <Text style={fs.unitText}>km</Text>
      </View>

      {renderLabel('페이스', { required: true, hint: '1km당 분\'초"' })}
      <View style={fs.paceRow}>
        <View style={[fs.paceTile, focusedField === 'minPace' && fs.inputFocused]}>
          <Text style={fs.paceTileLabel}>가장 빠른 페이스</Text>
          <TextInput
            style={fs.paceInput}
            value={minPace}
            onChangeText={handleMinPaceChange}
            placeholder="5'30&quot;"
            placeholderTextColor={colors.TEXT_SECONDARY}
            keyboardType="numeric"
            returnKeyType="done"
            blurOnSubmit={true}
            onFocus={() => setFocusedField('minPace')}
            onBlur={() => setFocusedField(null)}
            accessibilityLabel="가장 빠른 페이스"
          />
        </View>
        <Text style={fs.paceSeparator}>~</Text>
        <View style={[fs.paceTile, focusedField === 'maxPace' && fs.inputFocused]}>
          <Text style={fs.paceTileLabel}>가장 느린 페이스</Text>
          <TextInput
            style={fs.paceInput}
            value={maxPace}
            onChangeText={handleMaxPaceChange}
            placeholder="6'30&quot;"
            placeholderTextColor={colors.TEXT_SECONDARY}
            keyboardType="numeric"
            returnKeyType="done"
            blurOnSubmit={true}
            onFocus={() => setFocusedField('maxPace')}
            onBlur={() => setFocusedField(null)}
            accessibilityLabel="가장 느린 페이스"
          />
        </View>
      </View>
      <Text style={fs.hint}>숫자만 입력하면 됩니다. 예: 530 → 5'30"</Text>

      {renderLabel('난이도', { required: true })}
      <View style={fs.segment}>
        {difficulties.map((diff) => (
          <TouchableOpacity
            key={diff.name}
            style={[fs.segmentItem, difficulty === diff.name && fs.segmentItemOn]}
            onPress={() => setDifficulty(diff.name)}
            accessibilityRole="button"
            accessibilityState={{ selected: difficulty === diff.name }}
          >
            <Text style={fs.segmentName}>{diff.name}</Text>
            <Text style={fs.segmentDescription}>{diff.description}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );

  // 해시태그 관련 상태 추가
  const [hashtagInput, setHashtagInput] = useState('');

  // 해시태그 추가 (직접 입력용)
  const addHashtag = (tag) => {
    // 모든 #과 공백을 제거하여 깨끗한 태그 생성
    const cleanTag = tag.replace(/[#\s]/g, '');
    if (cleanTag && cleanTag.length <= 20 && hashtags.split(' ').filter(t => t.trim()).length < 3) {
      const currentTags = hashtags.split(' ').filter(t => t.trim());
      // 이미 존재하는지 확인 (cleanTag로 비교)
      const existingTags = currentTags.map(t => t.replace(/^#+/, '')); // 기존 태그에서 # 제거
      if (!existingTags.includes(cleanTag)) {
        const newTags = [...currentTags, `#${cleanTag}`];
        setHashtags(newTags.join(' '));
      }
    } else if (hashtags.split(' ').filter(t => t.trim()).length >= 3) {
      Alert.alert('해시태그 제한', '해시태그는 최대 3개까지 입력할 수 있습니다.');
    }
    setHashtagInput('');
  };

  // 해시태그 삭제
  const removeHashtag = (tagToRemove) => {
    const currentTags = hashtags.split(' ').filter(t => t.trim());
    const newTags = currentTags.filter(tag => tag !== `#${tagToRemove}`);
    setHashtags(newTags.join(' '));
  };

  // 해시태그 키 입력 처리
  const handleHashtagKeyPress = (e) => {
    if (e.nativeEvent.key === 'Enter' || e.nativeEvent.key === ' ') {
      e.preventDefault();
      addHashtag(hashtagInput.trim());
    }
  };

  const participantCount = parseInt(maxParticipants, 10) || 0;

  // −/+ 버튼: 최소 2명(호스트 포함). 비어 있을 때 +를 누르면 2명부터 시작한다
  const changeParticipants = (delta) => {
    const base = participantCount || (delta > 0 ? 1 : 2);
    setMaxParticipants(String(Math.max(2, base + delta)));
  };

  const renderStep4 = () => (
    <View>
      <Text style={fs.question}>몇 명과 함께할까요?</Text>

      <View style={fs.stepper}>
        <TouchableOpacity
          style={[fs.stepperButton, participantCount <= 2 && fs.stepperButtonDisabled]}
          onPress={() => changeParticipants(-1)}
          disabled={participantCount <= 2}
          accessibilityRole="button"
          accessibilityLabel="인원 줄이기"
        >
          <Ionicons name="remove" size={22} color={colors.TEXT_SECONDARY_STRONG} />
        </TouchableOpacity>
        <View style={fs.stepperValue}>
          <TextInput
            style={fs.stepperInput}
            value={maxParticipants}
            onChangeText={(text) => {
              // 숫자만 입력 허용
              const numericValue = text.replace(/[^0-9]/g, '');
              setMaxParticipants(numericValue);
            }}
            placeholder="0"
            placeholderTextColor={colors.TEXT_SECONDARY}
            keyboardType="numeric"
            returnKeyType="done"
            blurOnSubmit={true}
            maxLength={3}
            accessibilityLabel="최대 참여 인원"
          />
          <Text style={fs.stepperUnit}>명 (나 포함)</Text>
        </View>
        <TouchableOpacity
          style={fs.stepperButton}
          onPress={() => changeParticipants(1)}
          accessibilityRole="button"
          accessibilityLabel="인원 늘리기"
        >
          <Ionicons name="add" size={22} color={colors.TEXT_SECONDARY_STRONG} />
        </TouchableOpacity>
      </View>
      <Text style={fs.hint}>최소 2명부터 설정할 수 있어요. 숫자를 눌러 직접 입력할 수도 있습니다.</Text>

      {renderLabel('해시태그', { hint: '선택 · 최대 3개' })}
      <TextInput
        style={[fs.input, focusedField === 'hashtag' && fs.inputFocused]}
        placeholder="태그 입력 후 엔터"
        placeholderTextColor={colors.TEXT_SECONDARY}
        value={hashtagInput}
        onChangeText={setHashtagInput}
        onSubmitEditing={() => addHashtag(hashtagInput.trim())}
        onFocus={() => setFocusedField('hashtag')}
        onBlur={() => setFocusedField(null)}
        maxLength={20}
      />

      {/* 선택된 해시태그들 */}
      {hashtags.split(' ').filter(t => t.trim()).length > 0 && (
        <View style={[fs.chips, { marginTop: 10 }]}>
          {hashtags.split(' ').filter(t => t.trim()).map((tag, index) => (
            <View key={index} style={fs.chip}>
              <Text style={fs.chipText}>{tag}</Text>
              <TouchableOpacity
                onPress={() => removeHashtag(tag.replace('#', ''))}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel={`${tag} 지우기`}
              >
                <Ionicons name="close" size={15} color={colors.TEXT_SECONDARY} />
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}

      {/* 모임 생성 주의사항 — 항상 펼쳐 둔다 */}
      <View style={fs.notice}>
        <Text style={fs.noticeTitle}>모임 생성 주의사항</Text>
        <Text style={fs.noticeText}>1. 모임 정보는 정확하게 입력해주세요</Text>
        <Text style={fs.noticeText}>2. 날씨가 나쁠 때는 모임을 취소하거나 연기해주세요</Text>
        <Text style={fs.noticeText}>3. 모임 취소 시, 참여자들과 소통하여 알려주세요</Text>
      </View>
    </View>
  );

  // 진행 표시: 얇은 4칸 막대 (단계 이름 글자는 두지 않는다)
  const renderStepIndicator = () => (
    <View
      style={fs.progress}
      accessible
      accessibilityLabel={`4단계 중 ${currentStep}단계`}
    >
      {[1, 2, 3, 4].map((step) => (
        <View
          key={step}
          style={[fs.progressSegment, step <= currentStep && fs.progressSegmentOn]}
        />
      ))}
    </View>
  );

  const getCurrentStepContent = () => {
    switch (currentStep) {
      case 1: return renderStep1();
      case 2: return renderStep2();
      case 3: return renderStep3();
      case 4: return renderStep4();
      default: return null;
    }
  };

  return (
    <View style={styles.flowContainer}>
      <View style={[styles.flowHeader, { paddingTop: insets.top + 16 }]}>
        <TouchableOpacity onPress={handleBack} style={styles.headerButton}>
          <Ionicons name="arrow-back" size={24} color={colors.TEXT} />
        </TouchableOpacity>
        <Text style={styles.flowTitle}>
          {editingEvent ? '모임 수정' : '새 모임 만들기'}
        </Text>
        <TouchableOpacity onPress={onClose} style={styles.headerButton}>
          <Ionicons name="close" size={24} color={colors.TEXT} />
        </TouchableOpacity>
      </View>

      <ScrollView 
        ref={scrollViewRef}
        style={styles.flowContent} 
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContentContainer,
          { paddingBottom: keyboardVisible ? Math.max(210, bottomNavHeight + 24) : bottomNavHeight + 24 }
        ]}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={true}
        nestedScrollEnabled={true}
      >
        {renderStepIndicator()}
        {getCurrentStepContent()}
      </ScrollView>

      <View
        style={[fs.bottomNav, { bottom: 0, paddingBottom: 16 + insets.bottom }]}
        onLayout={(e) => {
          const h = Math.ceil(e.nativeEvent.layout.height);
          if (h > 0 && h !== bottomNavHeight) setBottomNavHeight(h);
        }}
      >
        <TouchableOpacity
          style={[fs.navButton, fs.navButtonBack]}
          onPress={handleBack}
        >
          <Text style={fs.navButtonBackText}>
            {currentStep === 1 ? '취소' : '이전'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            fs.navButton,
            fs.navButtonNext,
            !canProceed() && fs.navButtonNextDisabled,
          ]}
          onPress={handleNext}
          disabled={!canProceed() || isSubmitting}
        >
          <Text style={[
            fs.navButtonNextText,
            !canProceed() && fs.navButtonNextTextDisabled,
          ]}>
            {isSubmitting ? '저장 중...' : currentStep === 4 ? (editingEvent ? '수정 완료' : '모임 만들기') : '다음'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};
// 모임탭 첫 화면(다가오는 내 모임 + 내 모임 목록) 전용 스타일 (확정안: design/schedule-tab-redesign/README.md)
// 밝은 테마에서는 시안 글자가 잘 안 보여 선택된 탭 글자는 본문 색을 쓰고, 시안은 밑줄과 버튼 바탕에만 쓴다.
const createTabStyles = (colors, isDark) => {
  const cardBg = isDark ? colors.CARD : colors.SURFACE;
  const raisedBg = isDark ? colors.SURFACE : colors.BORDER;
  const tintBg = colors.PRIMARY + '29';

  return StyleSheet.create({
    groupContent: {
      paddingHorizontal: 16,
    },
    sectionTitle: {
      fontSize: 18,
      fontFamily: 'Pretendard-SemiBold',
      color: colors.TEXT,
      marginTop: 8,
      marginBottom: 10,
    },

    // 다가오는 내 모임
    hero: {
      borderRadius: 16,
      overflow: 'hidden',
      backgroundColor: cardBg,
      borderWidth: 1,
      borderColor: colors.BORDER,
    },
    heroPhoto: {
      height: 112,
      backgroundColor: colors.BANNER_PLACEHOLDER,
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroDday: {
      position: 'absolute',
      left: 10,
      top: 10,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 9,
      backgroundColor: colors.PRIMARY,
    },
    heroDdayText: {
      fontSize: 12,
      fontFamily: 'Pretendard-Bold',
      color: colors.ON_PRIMARY,
    },
    heroWhen: {
      position: 'absolute',
      right: 10,
      top: 10,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 9,
      backgroundColor: 'rgba(15, 17, 21, 0.78)',
    },
    heroWhenText: {
      fontSize: 12,
      fontFamily: 'Pretendard-SemiBold',
      color: '#FFFFFF',
    },
    heroBody: {
      paddingHorizontal: 12,
      paddingTop: 10,
      paddingBottom: 12,
    },
    heroTitle: {
      fontSize: 16,
      fontFamily: 'Pretendard-SemiBold',
      color: colors.TEXT,
    },
    heroSub: {
      marginTop: 3,
      fontSize: 13,
      fontFamily: 'Pretendard-Regular',
      color: colors.TEXT_SECONDARY,
    },

    // 목록 탭
    tabs: {
      flexDirection: 'row',
      gap: 20,
      marginTop: 14,
      borderBottomWidth: 1,
      borderBottomColor: colors.BORDER,
    },
    tab: {
      paddingVertical: 10,
      borderBottomWidth: 2,
      borderBottomColor: 'transparent',
      marginBottom: -1,
    },
    tabOn: {
      borderBottomColor: colors.PRIMARY,
    },
    tabText: {
      fontSize: 15,
      fontFamily: 'Pretendard-SemiBold',
      color: colors.TEXT_SECONDARY,
    },
    tabTextOn: {
      color: isDark ? colors.PRIMARY : colors.TEXT,
    },
    tabCount: {
      fontSize: 12,
      fontFamily: 'Pretendard-Medium',
    },
    tabDot: {
      position: 'absolute',
      top: 8,
      right: -8,
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.ERROR,
    },

    // 목록 한 줄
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
    rowThumb: {
      width: 68,
      height: 68,
      borderRadius: 12,
      backgroundColor: colors.BANNER_PLACEHOLDER,
    },
    rowThumbPlaceholder: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    rowDot: {
      position: 'absolute',
      top: -3,
      right: -3,
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.ERROR,
      borderWidth: 2,
      borderColor: colors.BACKGROUND,
    },
    rowBody: {
      flex: 1,
      minWidth: 0,
    },
    rowWhenLine: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    rowWhen: {
      flexShrink: 1,
      fontSize: 12,
      fontFamily: 'Pretendard-SemiBold',
      color: colors.TEXT_SECONDARY_STRONG,
    },
    ddayChip: {
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: 6,
      backgroundColor: tintBg,
    },
    ddayChipText: {
      fontSize: 11,
      fontFamily: 'Pretendard-Bold',
      color: colors.TEXT_SECONDARY_STRONG,
    },
    rowTitle: {
      marginTop: 3,
      fontSize: 15,
      fontFamily: 'Pretendard-SemiBold',
      color: colors.TEXT,
    },
    rowSub: {
      marginTop: 3,
      fontSize: 12,
      fontFamily: 'Pretendard-Regular',
      color: colors.TEXT_SECONDARY,
    },
    rowActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    rowButton: {
      paddingHorizontal: 11,
      paddingVertical: 8,
      borderRadius: 14,
      backgroundColor: colors.PRIMARY,
    },
    rowButtonText: {
      fontSize: 12,
      fontFamily: 'Pretendard-SemiBold',
      color: colors.ON_PRIMARY,
    },
    rowButtonDone: {
      backgroundColor: raisedBg,
    },
    rowButtonDoneText: {
      color: colors.TEXT_SECONDARY_STRONG,
    },
    rowIconButton: {
      padding: 6,
    },

    // 빈 상태
    empty: {
      alignItems: 'center',
      paddingTop: 36,
      paddingHorizontal: 12,
    },
    emptyArt: {
      marginBottom: 12,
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
    emptyButtons: {
      flexDirection: 'row',
      gap: 8,
      alignSelf: 'stretch',
      marginTop: 18,
    },
    emptyButton: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: 13,
      borderRadius: 14,
      backgroundColor: raisedBg,
    },
    emptyButtonPrimary: {
      backgroundColor: colors.PRIMARY,
    },
    emptyButtonText: {
      fontSize: 14,
      fontFamily: 'Pretendard-SemiBold',
      color: colors.TEXT_SECONDARY_STRONG,
    },
    emptyButtonPrimaryText: {
      color: colors.ON_PRIMARY,
    },

    // 떠 있는 모임 만들기 버튼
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

    // 러닝 피드 (확정안: design/settings-feed-redesign/README.md)
    feedSummary: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginHorizontal: 16,
      marginBottom: 12,
      padding: 16,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.BORDER,
      backgroundColor: cardBg,
    },
    feedSummaryBody: {
      flex: 1,
    },
    feedSummaryLabel: {
      fontSize: 13,
      color: colors.TEXT_SECONDARY,
      fontFamily: 'Pretendard-Regular',
    },
    feedSummaryValue: {
      marginTop: 2,
      fontSize: 22,
      color: colors.TEXT,
      fontFamily: 'Pretendard-Bold',
    },
    feedSummaryCount: {
      fontSize: 14,
      color: colors.TEXT_SECONDARY,
      fontFamily: 'Pretendard-SemiBold',
    },
    feedSummaryLink: {
      fontSize: 14,
      color: colors.TEXT_SECONDARY_STRONG,
      fontFamily: 'Pretendard-SemiBold',
    },
    feedNotice: {
      alignItems: 'center',
      marginHorizontal: 16,
      paddingVertical: 28,
      paddingHorizontal: 16,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.BORDER,
      backgroundColor: cardBg,
      gap: 6,
    },
    feedNoticeTitle: {
      fontSize: 16,
      color: colors.TEXT,
      fontFamily: 'Pretendard-Bold',
    },
    feedNoticeText: {
      fontSize: 13,
      lineHeight: 19,
      color: colors.TEXT_SECONDARY,
      textAlign: 'center',
      fontFamily: 'Pretendard-Regular',
    },
    feedNoticeButton: {
      marginTop: 8,
      height: 44,
      paddingHorizontal: 18,
      borderRadius: 12,
      backgroundColor: colors.PRIMARY,
      alignItems: 'center',
      justifyContent: 'center',
    },
    feedNoticeButtonText: {
      fontSize: 15,
      color: colors.ON_PRIMARY,
      fontFamily: 'Pretendard-Bold',
    },
    feedList: {
      paddingHorizontal: 16,
      gap: 12,
    },
    feedCard: {
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.BORDER,
      backgroundColor: cardBg,
      overflow: 'hidden',
    },
    feedHead: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 50,
      paddingLeft: 16,
      paddingRight: 2,
      paddingTop: 6,
    },
    feedWhen: {
      flex: 1,
      fontSize: 16,
      color: colors.TEXT,
      fontFamily: 'Pretendard-Bold',
    },
    feedMore: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    feedChips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      paddingHorizontal: 16,
      paddingBottom: 12,
    },
    feedChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      height: 26,
      paddingHorizontal: 9,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.BORDER,
    },
    feedChipRunOn: {
      borderColor: colors.PRIMARY,
      backgroundColor: tintBg,
    },
    feedChipText: {
      fontSize: 12,
      color: colors.TEXT_SECONDARY_STRONG,
      fontFamily: 'Pretendard-SemiBold',
    },
    feedChipTextRunOn: {
      color: colors.TEXT,
    },
    feedChipDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    feedMap: {
      marginHorizontal: 16,
      borderRadius: 12,
      overflow: 'hidden',
    },
    feedStats: {
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 16,
      paddingTop: 14,
    },
    feedStat: {
      flex: 1,
    },
    feedStatValue: {
      fontSize: 22,
      color: colors.TEXT,
      fontFamily: 'Pretendard-Bold',
    },
    feedStatLabel: {
      marginTop: 2,
      fontSize: 13,
      color: colors.TEXT_SECONDARY,
      fontFamily: 'Pretendard-Regular',
    },
    feedMemo: {
      marginHorizontal: 16,
      marginTop: 12,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: 10,
      overflow: 'hidden',
      backgroundColor: raisedBg,
      fontSize: 14,
      lineHeight: 20,
      color: colors.TEXT_SECONDARY_STRONG,
      fontFamily: 'Pretendard-Regular',
    },
    feedPanel: {
      marginHorizontal: 16,
      marginTop: 12,
      padding: 14,
      borderRadius: 12,
      backgroundColor: raisedBg,
      gap: 10,
    },
    feedPanelHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    feedPanelTitle: {
      fontSize: 14,
      color: colors.TEXT_SECONDARY_STRONG,
      fontFamily: 'Pretendard-SemiBold',
    },
    feedPanelValue: {
      fontSize: 14,
      color: colors.TEXT,
      fontFamily: 'Pretendard-Bold',
    },
    feedEffortRow: {
      flexDirection: 'row',
      gap: 3,
    },
    feedEffortTap: {
      flex: 1,
      height: 44,
      justifyContent: 'center',
    },
    feedEffortBar: {
      height: 26,
      borderRadius: 5,
      backgroundColor: isDark ? colors.BORDER : colors.DIVIDER,
    },
    feedEffortLabels: {
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    feedEffortLabel: {
      fontSize: 12,
      color: colors.TEXT_SECONDARY,
      fontFamily: 'Pretendard-Regular',
    },
    feedMemoInput: {
      minHeight: 72,
      padding: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.BORDER,
      backgroundColor: cardBg,
      color: colors.TEXT,
      fontSize: 15,
      textAlignVertical: 'top',
      fontFamily: 'Pretendard-Regular',
    },
    feedMemoSave: {
      height: 44,
      paddingHorizontal: 18,
      borderRadius: 12,
      backgroundColor: colors.PRIMARY,
      alignItems: 'center',
      justifyContent: 'center',
    },
    feedMemoSaveText: {
      fontSize: 15,
      color: colors.ON_PRIMARY,
      fontFamily: 'Pretendard-Bold',
    },
    feedActions: {
      flexDirection: 'row',
      marginTop: 12,
      borderTopWidth: 1,
      borderTopColor: colors.BORDER,
    },
    feedAction: {
      flex: 1,
      height: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    feedActionText: {
      fontSize: 14,
      color: colors.TEXT_SECONDARY_STRONG,
      fontFamily: 'Pretendard-SemiBold',
    },
    feedActionTextOn: {
      color: colors.TEXT,
      fontFamily: 'Pretendard-Bold',
    },
  });
};

// 모임 만들기 4단계 화면 전용 스타일 (확정안: design/create-flow-redesign/README.md)
// 밝은 테마에서는 시안 글자가 잘 안 보여 "필수" 표시는 본문 색을 쓰고, 입력칸 바탕은 흰색(SURFACE)이다.
const createFlowStyles = (colors, isDark) => {
  const fieldBg = isDark ? colors.CARD : colors.SURFACE;
  const raisedBg = isDark ? colors.SURFACE : colors.BORDER;

  return StyleSheet.create({
    progress: {
      flexDirection: 'row',
      gap: 4,
      marginBottom: 20,
    },
    progressSegment: {
      flex: 1,
      height: 4,
      borderRadius: 2,
      backgroundColor: raisedBg,
    },
    progressSegmentOn: {
      backgroundColor: colors.PRIMARY,
    },
    question: {
      fontSize: 22,
      lineHeight: 30,
      fontFamily: 'Pretendard-Bold',
      color: colors.TEXT,
      marginBottom: 16,
    },
    labelRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'baseline',
      gap: 12,
      marginTop: 22,
      marginBottom: 8,
    },
    label: {
      fontSize: 14,
      fontFamily: 'Pretendard-SemiBold',
      color: colors.TEXT_SECONDARY_STRONG,
    },
    required: {
      color: isDark ? colors.PRIMARY : colors.TEXT,
    },
    labelHint: {
      flexShrink: 1,
      fontSize: 12,
      fontFamily: 'Pretendard-Regular',
      color: colors.TEXT_SECONDARY,
    },
    input: {
      backgroundColor: fieldBg,
      borderWidth: 1,
      borderColor: colors.BORDER,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 13,
      minHeight: 48,
      fontSize: 16,
      fontFamily: 'Pretendard-Regular',
      color: colors.TEXT,
    },
    inputFocused: {
      borderColor: colors.PRIMARY,
    },
    inputMultiline: {
      minHeight: 96,
      textAlignVertical: 'top',
    },
    inputTwoLines: {
      minHeight: 56,
      textAlignVertical: 'top',
    },
    hint: {
      marginTop: 6,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: 'Pretendard-Regular',
      color: colors.TEXT_SECONDARY,
    },

    // 칩 (러닝 유형, 빠른 날짜, 해시태그)
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: 19,
      borderWidth: 1,
      borderColor: colors.BORDER,
    },
    chipOn: {
      backgroundColor: colors.PRIMARY,
      borderColor: colors.PRIMARY,
    },
    chipText: {
      fontSize: 14,
      fontFamily: 'Pretendard-Medium',
      color: colors.TEXT_SECONDARY_STRONG,
    },
    chipTextOn: {
      fontFamily: 'Pretendard-SemiBold',
      color: colors.ON_PRIMARY,
    },

    // 모임 사진
    photoBox: {
      height: 132,
      borderRadius: 14,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.BORDER,
      backgroundColor: fieldBg,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      overflow: 'hidden',
    },
    photoBoxFilled: {
      borderStyle: 'solid',
    },
    photoTitle: {
      fontSize: 14,
      fontFamily: 'Pretendard-SemiBold',
      color: colors.TEXT_SECONDARY_STRONG,
    },
    photoSub: {
      fontSize: 13,
      fontFamily: 'Pretendard-Regular',
      color: colors.TEXT_SECONDARY,
    },

    // 날짜·시간 타일
    tiles: {
      flexDirection: 'row',
      gap: 8,
      marginTop: 10,
    },
    tile: {
      flex: 1,
      backgroundColor: fieldBg,
      borderWidth: 1,
      borderColor: colors.BORDER,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 11,
    },
    tileLabel: {
      fontSize: 12,
      fontFamily: 'Pretendard-Regular',
      color: colors.TEXT_SECONDARY,
      marginBottom: 3,
    },
    tileValue: {
      fontSize: 16,
      fontFamily: 'Pretendard-SemiBold',
      color: colors.TEXT,
    },

    // 거리 (입력칸 오른쪽에 단위)
    unitField: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: fieldBg,
      borderWidth: 1,
      borderColor: colors.BORDER,
      borderRadius: 12,
      paddingHorizontal: 12,
      minHeight: 50,
    },
    unitInput: {
      flex: 1,
      paddingVertical: 13,
      fontSize: 16,
      fontFamily: 'Pretendard-SemiBold',
      color: colors.TEXT,
    },
    unitText: {
      fontSize: 14,
      fontFamily: 'Pretendard-Regular',
      color: colors.TEXT_SECONDARY,
    },

    // 페이스
    paceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    paceTile: {
      flex: 1,
      backgroundColor: fieldBg,
      borderWidth: 1,
      borderColor: colors.BORDER,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingTop: 14,
      paddingBottom: 14,
    },
    paceTileLabel: {
      fontSize: 12,
      fontFamily: 'Pretendard-Regular',
      color: colors.TEXT_SECONDARY,
      marginBottom: 5,
    },
    paceInput: {
      padding: 0,
      minHeight: 26,
      fontSize: 17,
      fontFamily: 'Pretendard-SemiBold',
      color: colors.TEXT,
    },
    paceSeparator: {
      fontSize: 16,
      color: colors.TEXT_SECONDARY,
    },

    // 난이도 (한 줄 선택 막대)
    segment: {
      flexDirection: 'row',
      backgroundColor: colors.CARD,
      borderWidth: 1,
      borderColor: colors.BORDER,
      borderRadius: 12,
      padding: 3,
    },
    segmentItem: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: 14,
      paddingHorizontal: 4,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    segmentItemOn: {
      backgroundColor: colors.SURFACE,
      borderColor: colors.PRIMARY,
    },
    segmentName: {
      fontSize: 16,
      fontFamily: 'Pretendard-SemiBold',
      color: colors.TEXT,
      marginBottom: 3,
    },
    segmentDescription: {
      fontSize: 12,
      fontFamily: 'Pretendard-Regular',
      color: colors.TEXT_SECONDARY,
    },

    // 최대 인원 (−/+)
    stepper: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: fieldBg,
      borderWidth: 1,
      borderColor: colors.BORDER,
      borderRadius: 12,
      padding: 8,
    },
    stepperButton: {
      width: 44,
      height: 44,
      borderRadius: 10,
      backgroundColor: raisedBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepperButtonDisabled: {
      opacity: 0.4,
    },
    stepperValue: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
    },
    stepperInput: {
      minWidth: 36,
      padding: 0,
      textAlign: 'center',
      fontSize: 20,
      fontFamily: 'Pretendard-Bold',
      color: colors.TEXT,
    },
    stepperUnit: {
      fontSize: 13,
      fontFamily: 'Pretendard-Regular',
      color: colors.TEXT_SECONDARY,
    },

    // 주의사항 (항상 펼침)
    notice: {
      marginTop: 22,
      paddingHorizontal: 14,
      paddingVertical: 13,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.BORDER,
      backgroundColor: fieldBg,
    },
    noticeTitle: {
      fontSize: 14,
      fontFamily: 'Pretendard-SemiBold',
      color: colors.TEXT_SECONDARY_STRONG,
      marginBottom: 6,
    },
    noticeText: {
      fontSize: 13,
      lineHeight: 21,
      fontFamily: 'Pretendard-Regular',
      color: colors.TEXT_SECONDARY,
    },

    // 하단 버튼 — 두 버튼은 항상 같은 너비
    bottomNav: {
      position: 'absolute',
      left: 0,
      right: 0,
      flexDirection: 'row',
      gap: 10,
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 16,
      borderTopWidth: 1,
      borderTopColor: colors.BORDER,
      backgroundColor: colors.BACKGROUND,
    },
    navButton: {
      flex: 1,
      paddingVertical: 14,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    navButtonBack: {
      backgroundColor: raisedBg,
    },
    navButtonNext: {
      backgroundColor: colors.PRIMARY,
    },
    navButtonNextDisabled: {
      backgroundColor: raisedBg,
    },
    navButtonBackText: {
      fontSize: 16,
      fontFamily: 'Pretendard-SemiBold',
      color: colors.TEXT_SECONDARY_STRONG,
    },
    navButtonNextText: {
      fontSize: 16,
      fontFamily: 'Pretendard-SemiBold',
      color: colors.ON_PRIMARY,
    },
    navButtonNextTextDisabled: {
      color: colors.TEXT_SECONDARY,
    },
  });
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
    paddingBottom: 100, // 기본값 — 실제 여백은 화면에서 탭바 높이 기준으로 덮어씀
  },
  organizerAvatarText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  leaveButton: {
    padding: 8,
    minWidth: 36,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  
  // 헤더 섹션 (러닝 제목과 난이도)
  eventHeaderSection: {
    paddingTop: 10,
    paddingHorizontal: 16,
    paddingBottom: 10,
    position: 'relative',
  },
  eventTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 6,
    marginRight: 80, // 액션 버튼 공간 확보
    gap: 10,
  },
  eventEmoji: {
    fontSize: 30,
    marginTop: 2,
  },
  eventTitleContainer: {
    flex: 1,
  },
  organizerText: {
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
    marginTop: 4,
    fontWeight: '500',
    fontFamily: 'Pretendard-Medium',
  },
  
  // 난이도 배지 (헤더용)
  difficultyBadgeHeader: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    marginLeft: 12,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  difficultyTextHeader: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ffffff',
    textAlign: 'center',
    fontFamily: 'Pretendard-Bold',
  },
  

  
  eventActions: {
    flexDirection: 'row',
    gap: 8,
    position: 'absolute',
    top: 10,
    right: 16,
  },
  
  // 구분선
  eventDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    marginHorizontal: -16,
    marginTop: 8,
  },
  
  // 상세 정보 섹션
  eventDetailsSection: {
    padding: 16,
    paddingTop: 12,
    gap: 16,
  },
  eventDetailItem: {
    marginBottom: 4,
  },
  eventDetailItemWithRecruitment: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  eventDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  eventDetailLabel: {
    fontSize: 12,
    color: colors.TEXT_SECONDARY,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    width: 50,
    textAlign: 'left',
    marginBottom: 2,
    fontFamily: 'Pretendard-Bold',
  },
  eventDetailText: {
    fontSize: 17,
    color: colors.TEXT,
    fontWeight: '600',
    flex: 1,
    lineHeight: 22,
    fontFamily: 'Pretendard-SemiBold',
  },

  // 모집 현황 스타일
  recruitmentStatusContainer: {
    alignSelf: 'flex-start',
    marginTop: 2,
  },
  recruitmentStatusText: {
    fontSize: 14,
    color: '#FFFFFF',
    fontWeight: '600',
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#E6C200',
    borderRadius: 8,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
    fontFamily: 'Pretendard-SemiBold',
  },
  
  // 하단 배지 섹션
  eventFooter: {
    padding: 16,
    paddingTop: 8,
  },
  eventBadges: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  hashtagBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: colors.PRIMARY + '20',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.PRIMARY + '40',
  },
  hashtagText: {
    fontSize: 12,
    fontWeight: '500',
    fontFamily: 'Pretendard-Medium',
    color: colors.PRIMARY,
  },
  publicBadge: {
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: colors.PRIMARY + '20',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.PRIMARY + '40',
  },
  publicText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.PRIMARY,
  },
  addMoreButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  addMoreButtonText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.PRIMARY,
    marginLeft: 8,
  },
  // Flow styles
  flowContainer: {
    flex: 1,
    backgroundColor: colors.BACKGROUND,
  },
  flowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 5,
    paddingTop: 16,

  },
  headerButton: {
    padding: 8,
  },
  flowTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: colors.TEXT,
  },
  flowContent: {
    flex: 1,
  },
      scrollContentContainer: {
      paddingTop: 20,
      paddingHorizontal: 20,
      flexGrow: 1,
    },
  eventImagePreview: {
    ...StyleSheet.absoluteFillObject,
  },
  eventImageChangeBadge: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(15, 17, 21, 0.72)',
  },
  eventImageChangeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },


  dateTimePickerContainer: {
    backgroundColor: colors.SURFACE,
    margin: 20,
    borderRadius: 12,
    padding: 20,
    width: '90%',
  },
  datePickerContainer: {
    backgroundColor: colors.SURFACE,
    margin: 20,
    borderRadius: 12,
    padding: 0,
    width: '90%',
    overflow: 'hidden',
  },
  timeDropdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  timeDropdown: {
    flex: 1,
    color: colors.TEXT,
  },
  datePickerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.BORDER,
  },
  datePickerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.TEXT,
  },
  datePickerCancelText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.TEXT_SECONDARY,
  },
  datePickerConfirmText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.PRIMARY,
  },
  dateTimePicker: {
    backgroundColor: colors.SURFACE,
    height: 200,
  },
  dateTimeActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 20,
  },
  cancelButton: {
    padding: 12,
    borderWidth: 1,
    borderColor: colors.BORDER,
    borderRadius: 8,
  },
  cancelButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.TEXT_SECONDARY,
  },
  confirmButton: {
    padding: 12,
    backgroundColor: colors.PRIMARY,
    borderRadius: 8,
  },
  confirmButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#000000',
  },
  shareOption: {
    backgroundColor: colors.SURFACE,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.BORDER,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  shareOptionSelected: {
    borderColor: colors.PRIMARY,
    backgroundColor: colors.PRIMARY + '20',
    borderWidth: 1,
  },
  shareOptionContent: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 12,
  },
  shareOptionText: {
    flex: 1,
  },
  shareOptionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.TEXT,
  },
  shareOptionDescription: {
    fontSize: 14,
    color: colors.TEXT_SECONDARY,
    marginTop: 2,
  },
  
  // 주의사항 섹션 스타일
  
  // 장소 선택 관련 스타일
  locationTypeGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  locationTypeCard: {
    flex: 1,
    backgroundColor: colors.SURFACE,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.BORDER,
    alignItems: 'center',
  },
  locationTypeCardSelected: {
    borderColor: colors.PRIMARY,
    backgroundColor: colors.PRIMARY + '20',
    borderWidth: 1,
  },
  locationTypeEmoji: {
    fontSize: 32,
  },
  locationTypeName: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.TEXT,
    marginBottom: 4,
  },
  locationTypeDescription: {
    fontSize: 12,
    color: colors.TEXT_SECONDARY,
  },
  
  locationGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  locationCard: {
    backgroundColor: colors.SURFACE,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.BORDER,
    alignItems: 'center',
    width: '47%',
    position: 'relative',
  },
  locationCardSelected: {
    borderColor: colors.PRIMARY,
    backgroundColor: colors.PRIMARY + '20',
    borderWidth: 1,
  },
  locationEmoji: {
    fontSize: 24,
    marginBottom: 8,
  },
  locationName: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.TEXT,
    textAlign: 'center',
    marginBottom: 4,
  },
  locationDistance: {
    fontSize: 12,
    color: colors.TEXT_SECONDARY,
    marginBottom: 8,
  },
  mapButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: colors.PRIMARY + '20',
    borderRadius: 6,
  },
  mapButtonText: {
    fontSize: 11,
    color: colors.PRIMARY,
    fontWeight: '500',
  },
  
  // 선택된 장소 표시 스타일
  selectedLocationDisplay: {
    backgroundColor: colors.SURFACE,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.PRIMARY,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectedLocationInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  selectedLocationEmoji: {
    fontSize: 24,
    marginRight: 12,
  },
  selectedLocationText: {
    flex: 1,
  },
  selectedLocationName: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.TEXT,
    marginBottom: 2,
  },
  selectedLocationDescription: {
    fontSize: 12,
    color: colors.TEXT_SECONDARY,
  },
  
  // 장소 선택 모달 스타일
  locationModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  locationModalBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  locationModalContainer: {
    backgroundColor: colors.SURFACE,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '85%',
    minHeight: '50%',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: -4,
    },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 10,
  },
  locationModalHandle: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  locationModalHandleBar: {
    width: 40,
    height: 4,
    backgroundColor: colors.BORDER,
    borderRadius: 2,
  },
  locationModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.BORDER,
  },
  locationModalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.TEXT,
  },
  locationModalCancelText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.TEXT_SECONDARY,
  },
  locationModalConfirmText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.PRIMARY,
  },
  locationModalConfirmTextDisabled: {
    color: colors.TEXT_SECONDARY,
  },
  locationModalContent: {
    flex: 1,
  },
  locationModalScrollContent: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    paddingBottom: 40,
  },
  
  // 카카오맵 WebView 스타일
  kakaoMapContainer: {
    flex: 1,
    backgroundColor: colors.CARD,
  },
  kakaoMapWebView: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  
  // 새로운 인라인 장소 선택 스타일
  // 장소 검색바 스타일
  locationSearchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.SURFACE,
    borderRadius: 12,
    paddingHorizontal: 12,
    marginBottom: 16,
    height: 44,
    borderWidth: 1,
    borderColor: colors.BORDER,
  },
  locationSearchIcon: {
    marginRight: 8,
  },
  locationSearchInput: {
    flex: 1,
    color: colors.TEXT,
    fontSize: 14,
  },
  locationSearchLoading: {
    marginLeft: 8,
  },
  locationSearchClearButton: {
    marginLeft: 8,
    padding: 4,
  },
  locationSearchResultsDropdown: {
    backgroundColor: colors.SURFACE,
    borderRadius: 12,
    maxHeight: 300,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colors.BORDER,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  locationSearchResultsList: {
    maxHeight: 300,
  },
  locationSearchResultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.BORDER,
  },
  locationSearchResultIcon: {
    marginRight: 12,
  },
  locationSearchResultContent: {
    flex: 1,
  },
  locationSearchResultTitle: {
    color: colors.TEXT,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 4,
  },
  locationSearchResultSubtitle: {
    color: colors.TEXT_SECONDARY,
    fontSize: 12,
  },
  locationSearchResultCategory: {
    color: colors.PRIMARY,
    fontSize: 10,
    marginTop: 2,
  },
  noSearchResultsContainer: {
    backgroundColor: colors.SURFACE,
    borderRadius: 12,
    padding: 20,
    marginBottom: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.BORDER,
  },
  noSearchResultsText: {
    color: colors.TEXT,
    fontSize: 14,
    fontWeight: '500',
    marginTop: 8,
  },
  noSearchResultsSubtext: {
    color: colors.TEXT_SECONDARY,
    fontSize: 12,
    marginTop: 4,
  },
  locationTypeContainer: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  locationTypeButton: {
    flex: 1,
    backgroundColor: colors.SURFACE,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.BORDER,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  locationTypeButtonSelected: {
    borderColor: colors.PRIMARY,
    backgroundColor: colors.PRIMARY + '20',
    borderWidth: 1,
  },
  locationTypeText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.TEXT,
  },
  
  // 구체적 장소 선택 스타일
  specificLocationContainer: {
    marginBottom: 8,
  },
  specificLocationLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.TEXT,
    marginBottom: 8,
  },
  dropdownButton: {
    backgroundColor: colors.SURFACE,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.BORDER,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  dropdownButtonText: {
    fontSize: 16,
    color: colors.TEXT_SECONDARY,
    flex: 1,
  },
  dropdownButtonTextSelected: {
    color: colors.TEXT,
    fontWeight: '500',
  },
  
  // 드롭다운 목록 스타일
  dropdownList: {
    backgroundColor: colors.SURFACE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.BORDER,
    marginTop: 8,
    maxHeight: 200,
    overflow: 'hidden',
  },
  dropdownScrollView: {
    maxHeight: 200,
  },
  dropdownItem: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.BORDER,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  dropdownItemSelected: {
    backgroundColor: colors.PRIMARY + '20',
  },
  dropdownItemText: {
    fontSize: 16,
    fontWeight: '500',
    color: colors.TEXT,
    flex: 1,
  },
  dropdownItemDistance: {
    fontSize: 12,
    color: colors.TEXT_SECONDARY,
  },
  popularBadgeSmall: {
    backgroundColor: colors.PRIMARY,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  popularBadgeSmallText: {
    fontSize: 10,
    fontWeight: 'bold',
    color: '#000000',
  },
  
  // 선택된 장소 섹션 스타일
  selectedLocationSection: {
    marginTop: 0,
  },
  selectedLocationCard: {
    backgroundColor: colors.SURFACE,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.PRIMARY,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  selectedLocationDistance: {
    fontSize: 12,
    color: colors.PRIMARY,
    fontWeight: '500',
  },
  coursePhotoSection: {
    marginBottom: 8,
  },
  coursePhotoButton: {
    backgroundColor: colors.SURFACE,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.BORDER,
    overflow: 'hidden',
  },
  coursePhotoButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    gap: 10,
  },
  coursePhotoIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.PRIMARY + '20',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coursePhotoTextContainer: {
    flex: 1,
  },
  coursePhotoButtonTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.TEXT,
    marginBottom: 2,
  },
  coursePhotoButtonSubtitle: {
    fontSize: 13,
    color: colors.TEXT,
    lineHeight: 16,
  },
  
  // 지도 안내 문구 스타일
  gpsPermissionNotice: {
    marginTop: 6,
    marginLeft: 22,
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
    lineHeight: 18,
  },
  locationErrorContainer: {
    height: 300,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.CARD,
    borderRadius: 8,
    marginTop: 8,
    paddingHorizontal: 24,
    gap: 8,
  },
  locationErrorTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FF4444',
    marginTop: 4,
  },
  locationErrorText: {
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
    textAlign: 'center',
    lineHeight: 20,
  },
  locationLoadingText: {
    fontSize: 14,
    color: colors.TEXT_SECONDARY,
    marginTop: 8,
  },
  
  // 주소·장소명 검색 스타일
  locationSearchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    paddingLeft: 12,
    paddingRight: 6,
    paddingVertical: 6,
    backgroundColor: colors.CARD,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.BORDER,
  },
  // StyleSheet.create 안에서는 Platform을 쓰지 않는다 (Expo [runtime not ready] 위험).
  // 플랫폼 차이는 정적 스타일을 나눠 두고 JSX에서 고른다.
  locationSearchInput: {
    flex: 1,
    fontSize: 15,
    color: colors.TEXT,
    paddingVertical: 8,
  },
  locationSearchInputAndroid: {
    paddingVertical: 4,
  },
  locationSearchButton: {
    minWidth: 56,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: colors.PRIMARY,
    justifyContent: 'center',
    alignItems: 'center',
  },
  locationSearchButtonDisabled: {
    opacity: 0.4,
  },
  locationSearchButtonText: {
    // 시안 배경 위 텍스트 — 라이트/다크 공통으로 검정이 대비가 가장 높다
    color: '#000000',
    fontSize: 14,
    fontWeight: '700',
  },
  locationResultsContainer: {
    marginTop: 8,
    backgroundColor: colors.SURFACE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.BORDER,
    overflow: 'hidden',
  },
  locationResultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.BORDER,
  },
  locationResultIcon: {
    marginRight: 10,
  },
  locationResultTextGroup: {
    flex: 1,
  },
  locationResultName: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.TEXT,
  },
  locationResultAddress: {
    marginTop: 2,
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
  },
  locationResultEmptyText: {
    paddingVertical: 14,
    paddingHorizontal: 12,
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
    lineHeight: 18,
  },

  // 인라인 카카오맵 스타일
  inlineMapSection: {
    marginTop: 8,
    marginHorizontal: -20,
  },
  inlineMapContainer: {
    height: 300,
    overflow: 'hidden',
    borderRadius: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
  },
  inlineMapWebView: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  // 확정 마커는 네이티브 기본 핀(pinColor)을 쓴다 — 커스텀 View 마커 스타일 불필요
  // 중앙 고정 핀 오버레이 (지도 중심에 떠 있는 위치 지정 핀)
  centerPinOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerPinTouchable: {
    alignItems: 'center',
    // 핀 아이콘의 뾰족한 끝(하단)이 지도 정중앙을 가리키도록 위로 보정
    transform: [{ translateY: -20 }],
  },
  centerPinBadge: {
    backgroundColor: 'rgba(0,0,0,0.75)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    marginBottom: 2,
    borderWidth: 1,
    borderColor: colors.PRIMARY,
  },
  centerPinBadgeText: {
    color: colors.PRIMARY,
    fontSize: 12,
    fontWeight: '700',
  },
  locationConfirmedBadge: {
    position: 'absolute',
    left: 12,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: colors.SURFACE,
    borderWidth: 1,
    borderColor: colors.BORDER,
  },
  locationConfirmedBadgeText: {
    fontSize: 12,
    fontFamily: 'Pretendard-SemiBold',
    color: colors.TEXT,
  },
  centerPinIcon: {
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  currentLocationButton: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.CARD,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.PRIMARY,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },

  // 상세 위치 입력 스타일
  
  // 개선된 상세 위치 입력 스타일

  // 해시태그 관련 스타일

  // 메인 옵션 카드 스타일

  // 모임/러닝 피드 토글
  modeToggleWrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: colors.BACKGROUND,
  },
  modeToggleContainer: {
    flexDirection: 'row',
    backgroundColor: colors.SURFACE,
    borderRadius: 12,
    padding: 4,
    position: 'relative',
  },
  modeTogglePill: {
    position: 'absolute',
    top: 4,
    left: 4,
    bottom: 4,
    borderRadius: 10,
    backgroundColor: colors.PRIMARY,
  },
  modeToggleButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    paddingVertical: 10,
  },
  modeToggleButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.TEXT_SECONDARY,
  },
  modeToggleButtonTextActive: {
    color: '#000000',
  },

  // 헤더 섹션 스타일
  headerSection: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: colors.TEXT,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: colors.TEXT_SECONDARY,
    lineHeight: 22,
  },



  // 업데이트된 이벤트 카드 스타일
  eventTitleContainer: {
    flex: 1,
  },
  organizerText: {
    fontSize: 12,
    color: colors.TEXT_SECONDARY,
    marginTop: 2,
  },
  creatorBadge: {
    backgroundColor: '#FFD700' + '20',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#FFD700' + '40',
  },
  creatorText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFD700',
  },
  joinedBadge: {
    backgroundColor: '#4CAF50' + '20',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#4CAF50' + '40',
  },
  joinedText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4CAF50',
  },
  endedBadge: {
    backgroundColor: '#FF6B35' + '20',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    marginLeft: 12,
    borderWidth: 1,
    borderColor: '#FF6B35' + '40',
    alignItems: 'center',
    justifyContent: 'center',
  },
  endedBadgeText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#FF6B35',
  },

  // 액션 모달 스타일
  actionModalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  actionModalBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  bottomModalContainer: {
    justifyContent: 'flex-end',
  },
  bottomModal: {
    backgroundColor: colors.SURFACE,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: 34, // 하단 안전 영역 고려
  },
  bottomMenuItem: {
    paddingVertical: 18,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  bottomMenuItemText: {
    fontSize: 18,
    color: colors.TEXT,
    fontWeight: '500',
  },
  bottomMenuItemTextDelete: {
    color: '#F44336',
  },
  bottomModalSeparator: {
    height: 8,
    backgroundColor: colors.BACKGROUND,
  },
  // 날짜/시간 선택 모달 오버레이
  datePickerModalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  datePickerModalBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  
  // 알림 표시 스타일
  notificationBadge: {
    width: 10,
    height: 10,
    backgroundColor: '#FF0022',
    borderRadius: 5,
    marginLeft: 8,
  },
  cardNotificationBadge: {
    width: 8,
    height: 8,
    backgroundColor: '#FF0022',
    borderRadius: 4,
    marginRight: 8,
  },
  optionRightContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  coursePhotoImageContainer: {
    alignItems: 'center',
    marginBottom: 24,
  },
  coursePhotoImage: {
    width: 220,
    height: 120,
    borderRadius: 16,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  coursePhotoImageText: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 4,
  },
  coursePhotoImageSubtext: {
    fontSize: 14,
    color: '#fff',
    opacity: 0.7,
  },
  coursePhotoInfo: {
    alignItems: 'center',
  },
  coursePhotoName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.TEXT,
    marginBottom: 4,
  },
  coursePhotoDescription: {
    fontSize: 14,
    color: colors.TEXT_SECONDARY,
    marginBottom: 4,
    textAlign: 'center',
  },
  coursePhotoDistance: {
    fontSize: 14,
    color: colors.PRIMARY,
    fontWeight: '500',
    marginBottom: 8,
  },
  coursePhotoFeatures: {
    marginTop: 8,
    alignItems: 'flex-start',
  },
  coursePhotoFeature: {
    fontSize: 13,
    color: colors.TEXT,
    marginBottom: 2,
  },
  coursePhotoLoading: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 120,
  },
  coursePhotoLoadingText: {
    color: colors.TEXT_SECONDARY,
    fontSize: 15,
  },
  
  // 러닝매너 작성 모달창 스타일
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: colors.SURFACE,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 20,
    paddingHorizontal: 20,
    paddingBottom: 40,
    maxHeight: '80%',
  },
  modalHeader: {
    marginBottom: 20,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  modalEventInfo: {
    backgroundColor: colors.CARD,
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
  },
  modalEventTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.TEXT,
    marginBottom: 12,
    fontFamily: 'Pretendard-SemiBold',
  },
  modalEventDetails: {
    gap: 8,
  },
  modalEventDetailItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalEventDetailText: {
    fontSize: 14,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Regular',
  },
  modalMessage: {
    fontSize: 16,
    color: colors.TEXT,
    textAlign: 'center',
    marginBottom: 24,
    fontFamily: 'Pretendard-Regular',
  },
  modalButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  modalButtonSecondary: {
    flex: 1,
    backgroundColor: colors.CARD,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  modalButtonSecondaryText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.TEXT,
    fontFamily: 'Pretendard-SemiBold',
  },
  modalButtonPrimary: {
    flex: 1,
    backgroundColor: colors.PRIMARY,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  modalButtonPrimaryText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#000000',
    fontFamily: 'Pretendard-SemiBold',
  },
});

// 모임탭 화면 래퍼. 예전에는 첫 진입 가이드를 띄웠지만 지금은 화면만 그린다
// (Context가 준비되기 전에는 그리지 않는 안전장치는 유지)
const ScheduleScreenWithGuide = (props) => {
  const authContext = useAuth();
  const eventsContext = useEvents();

  if (!authContext || !eventsContext) {
    return null;
  }

  return <ScheduleScreen {...props} />;
};


export default ScheduleScreenWithGuide;
export { ScheduleScreen }; 