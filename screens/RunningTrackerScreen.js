import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Pressable, Alert, Modal, ActivityIndicator, AppState, Linking, Animated, Vibration } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import MapView, { Marker, Polyline, PROVIDER_DEFAULT } from 'react-native-maps';
import * as Location from 'expo-location';
import { Audio } from 'expo-av';
import * as Notifications from 'expo-notifications';
import appleFitnessService from '../services/appleFitnessService';
import runOnRunningService from '../services/runOnRunningService';
import nativeRunningService from '../services/nativeRunningService';
import runningTrackingSessionService from '../services/runningTrackingSessionService';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import runningStatsService from '../services/runningStatsService';
import RunSummary from '../components/RunSummary';
import useHomeSummary from '../hooks/useHomeSummary';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { splitDistance, paceDisplay, formatDurationShort, weekProgress } from '../utils/runDisplay';
import { getCourseProgress, passesNear, OFF_COURSE_M } from '../utils/courseGeo';
import { getItemCoords, formatDistanceLabel } from '../utils/mapSheetList';

const GPS_START_CACHE_MAX_AGE_MS = 15000;
const START_COUNTDOWN_INTERVAL_MS = 700;
const HOLD_TO_END_MS = 900;

const toRad = (value) => (value * Math.PI) / 180;
const calcDistanceMeters = (from, to) => {
  const R = 6371e3;
  const dLat = toRad(to.latitude - from.latitude);
  const dLon = toRad(to.longitude - from.longitude);
  const lat1 = toRad(from.latitude);
  const lat2 = toRad(to.latitude);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

const formatDuration = (seconds) => {
  const safe = Math.max(0, Math.floor(seconds));
  const hh = Math.floor(safe / 3600);
  const mm = Math.floor((safe % 3600) / 60);
  const ss = safe % 60;
  if (hh > 0) return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
};

const formatDistance = (meters) => {
  if (meters < 1000) return `${Math.round(meters)}m`;
  return `${(meters / 1000).toFixed(2).replace(/\.?0+$/, '')}km`;
};

const formatPace = (distanceMeters, durationSeconds) => {
  if (!distanceMeters || !durationSeconds) return '0:00/km';
  const pace = (durationSeconds / distanceMeters) * 1000;
  const min = Math.floor(pace / 60);
  const sec = Math.floor(pace % 60);
  return `${min}:${String(sec).padStart(2, '0')}/km`;
};

const estimateCalories = (durationSeconds, weightKg = 70) => {
  const MET = 9.0;
  const hours = durationSeconds / 3600;
  return Math.max(0, Math.round(MET * weightKg * hours));
};

const calcPathDistanceMeters = (coordinates = []) => {
  if (!Array.isArray(coordinates) || coordinates.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < coordinates.length; i++) {
    total += calcDistanceMeters(coordinates[i - 1], coordinates[i]);
  }
  return total;
};

const toMapCoords = (coords = []) => (
  coords
    .map((coord) => ({
      latitude: Number(coord?.latitude),
      longitude: Number(coord?.longitude),
    }))
    .filter((coord) => Number.isFinite(coord.latitude) && Number.isFinite(coord.longitude))
);

const GPS_READY_BEEP_URI_1S = 'data:audio/wav;base64,UklGRmQfAABXQVZFZm10IBAAAAABAAEAoA8AAEAfAAACABAAZGF0YUAfAAAAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00wAAzCwAADTTAADMLAAANNMAAMwsAAA00w==';

const RunningTrackerScreen = ({ navigation, route }) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { weekDistanceMeters, weeklyGoalKm } = useHomeSummary(user);

  const [hasStartedRun, setHasStartedRun] = useState(false);
  const [isStartingRun, setIsStartingRun] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [distanceMeters, setDistanceMeters] = useState(0);
  const [currentPaceText, setCurrentPaceText] = useState('--:--/km');
  const [routeCoordinates, setRouteCoordinates] = useState([]);
  const [mapRouteCoordinates, setMapRouteCoordinates] = useState([]);
  const [preStartCurrentLocation, setPreStartCurrentLocation] = useState(null);
  const [isRunFinished, setIsRunFinished] = useState(false);
  const [isGpsPreparing, setIsGpsPreparing] = useState(true);
  const [showGpsReadyFeedback, setShowGpsReadyFeedback] = useState(false);
  const [runningMapReady, setRunningMapReady] = useState(false);
  const [showFinishConfirmModal, setShowFinishConfirmModal] = useState(false);
  const [pendingFinishData, setPendingFinishData] = useState(null);
  const [isSavingRun, setIsSavingRun] = useState(false);
  const [startCountdownNumber, setStartCountdownNumber] = useState(null);
  const [bgPermissionGranted, setBgPermissionGranted] = useState(true);
  const [showHoldHint, setShowHoldHint] = useState(false);
  // 이 코스로 달리기: { route, authorName, distanceMeters, place }. 없으면 평소 측정과 같다
  const [followCourse, setFollowCourse] = useState(route?.params?.followCourse || null);
  const followCourseRef = useRef(followCourse);
  const reachedCourseRef = useRef(false); // 코스에 한 번 올라선 뒤부터 벗어남을 알린다
  const offCourseRef = useRef(false);
  const holdAnim = useRef(new Animated.Value(0)).current;

  const runningMapRef = useRef(null);

  const startTimeRef = useRef(new Date());
  const distanceMetersRef = useRef(0);
  const routeCoordinatesRef = useRef([]);
  const runStartedAtMsRef = useRef(null);
  const totalPausedMsRef = useRef(0);
  const pauseStartedAtMsRef = useRef(null);
  const isPausedRef = useRef(false);
  const endedRef = useRef(false);
  const gpsReadyFeedbackShownRef = useRef(false);
  const gpsReadyFeedbackTimerRef = useRef(null);
  const latestGpsCoordRef = useRef(null);
  const latestGpsTimestampRef = useRef(null);
  const gpsDotAnimValuesRef = useRef([
    new Animated.Value(0),
    new Animated.Value(0),
    new Animated.Value(0),
  ]);
  const gpsDotLoopsRef = useRef([]);
  const startTransitionAnimRef = useRef(new Animated.Value(0));
  const activeSessionIdRef = useRef(null);
  const sessionSaveTimerRef = useRef(null);
  const appStateRef = useRef(AppState.currentState);
  const isRecoveryActiveRef = useRef(false);

  const averagePaceText = useMemo(
    () => formatPace(distanceMeters, elapsedSeconds),
    [distanceMeters, elapsedSeconds]
  );
  const startTransitionAnim = startTransitionAnimRef.current;

  // ─── 지도 경로 2초 주기 업데이트 ─────────────────────────────────────────
  useEffect(() => {
    const timer = setInterval(() => {
      const nextRoute = routeCoordinatesRef.current || [];
      setMapRouteCoordinates(nextRoute.length > 0 ? [...nextRoute] : []);
    }, 2000);
    return () => clearInterval(timer);
  }, []);

  // 경로 좌표 메모이제이션
  const mapCoords = useMemo(() => toMapCoords(mapRouteCoordinates), [mapRouteCoordinates]);

  // 현재 위치 (러닝 중: 마지막 좌표, 시작 전: GPS 위치)
  const mapCurrentLocation = useMemo(() => {
    if (mapCoords.length > 0) return mapCoords[mapCoords.length - 1];
    if (!hasStartedRun && preStartCurrentLocation) return preStartCurrentLocation;
    return null;
  }, [mapCoords, hasStartedRun, preStartCurrentLocation]);

  // 카메라 자동 추적 (러닝 중 + 일시정지 아닐 때)
  useEffect(() => {
    if (!isPaused && !isRunFinished && mapCurrentLocation) {
      runningMapRef.current?.animateToRegion({
        latitude: mapCurrentLocation.latitude,
        longitude: mapCurrentLocation.longitude,
        latitudeDelta: 0.005,
        longitudeDelta: 0.005,
      }, 300);
    }
  }, [mapCurrentLocation, isPaused, isRunFinished]);

  const playGpsReadyBeep = async () => {
    try {
      await Audio.setAudioModeAsync({ playsInSilentModeIOS: true });
      const { sound } = await Audio.Sound.createAsync(
        { uri: GPS_READY_BEEP_URI_1S },
        { shouldPlay: true, volume: 1.0, isLooping: false }
      );
      sound.setOnPlaybackStatusUpdate((status) => {
        if (status?.didJustFinish) sound.unloadAsync().catch(() => {});
      });
    } catch (error) {
      console.warn('⚠️ GPS 완료 비프음 재생 실패:', error?.message || error);
    }
  };

  const handleGpsReadyFeedback = () => {
    if (gpsReadyFeedbackShownRef.current) return;
    gpsReadyFeedbackShownRef.current = true;
    setShowGpsReadyFeedback(true);
    playGpsReadyBeep();
    if (gpsReadyFeedbackTimerRef.current) clearTimeout(gpsReadyFeedbackTimerRef.current);
    gpsReadyFeedbackTimerRef.current = setTimeout(() => {
      setShowGpsReadyFeedback(false);
      gpsReadyFeedbackTimerRef.current = null;
    }, 1400);
  };

  // ─── 타이머 ────────────────────────────────────────────────────────────────
  useEffect(() => {
    const timer = setInterval(() => {
      if (!hasStartedRun) {
        setElapsedSeconds(0);
        return;
      }
      if (isPausedRef.current) return;
      const now = Date.now();
      const started = runStartedAtMsRef.current || now;
      const rawElapsed = now - started - totalPausedMsRef.current;
      setElapsedSeconds(Math.max(0, Math.floor(rawElapsed / 1000)));
    }, 1000);
    return () => clearInterval(timer);
  }, [hasStartedRun]);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  // ─── 시작 전환 애니메이션 ─────────────────────────────────────────────────
  useEffect(() => {
    Animated.timing(startTransitionAnim, {
      toValue: hasStartedRun ? 1 : 0,
      duration: 260,
      useNativeDriver: true,
    }).start();
  }, [hasStartedRun, startTransitionAnim]);

  // ─── GPS 준비 중 점 애니메이션 ────────────────────────────────────────────
  useEffect(() => {
    gpsDotLoopsRef.current.forEach((loop) => loop?.stop?.());
    gpsDotLoopsRef.current = [];

    if (!isGpsPreparing) {
      gpsDotAnimValuesRef.current.forEach((value) => value.setValue(0));
      return undefined;
    }

    const makeLoop = (animatedValue, delayMs) => Animated.loop(
      Animated.sequence([
        Animated.delay(delayMs),
        Animated.timing(animatedValue, { toValue: 1, duration: 210, useNativeDriver: false }),
        Animated.timing(animatedValue, { toValue: 0, duration: 210, useNativeDriver: false }),
      ])
    );

    const loops = gpsDotAnimValuesRef.current.map((value, index) => makeLoop(value, index * 120));
    gpsDotLoopsRef.current = loops;
    loops.forEach((loop) => loop.start());
    return () => loops.forEach((loop) => loop.stop());
  }, [isGpsPreparing]);

  // ─── 코스 이탈 알림 ───────────────────────────────────────────────────────
  // 벗어나는 순간 한 번만 알리고, 코스로 돌아온 뒤 다시 벗어나면 또 알린다.
  // 화면이 꺼져 있으면 앱이 직접 진동을 울릴 수 없어서 알림으로 대신한다
  const checkOffCourse = (coord) => {
    const progress = getCourseProgress(coord, followCourseRef.current?.route);
    if (!progress) return;
    if (progress.offMeters <= OFF_COURSE_M) reachedCourseRef.current = true;
    if (!reachedCourseRef.current) return;

    if (!offCourseRef.current && progress.offMeters > OFF_COURSE_M) {
      offCourseRef.current = true;
      Vibration.vibrate();
      if (AppState.currentState !== 'active') {
        Notifications.scheduleNotificationAsync({
          content: { title: '코스에서 벗어났어요', body: `코스에서 ${Math.round(progress.offMeters)}m 떨어져 있어요.`, sound: true },
          trigger: null,
        }).catch(() => {});
      }
    } else if (offCourseRef.current && progress.offMeters < OFF_COURSE_M * 0.7) {
      offCourseRef.current = false; // 경계에서 알림이 반복되지 않게 70m 안으로 들어와야 복귀로 본다
    }
  };

  // ─── 네이티브 러닝 이벤트 구독 ────────────────────────────────────────────
  useEffect(() => {
    if (!hasStartedRun) return undefined;

    const locationSub = nativeRunningService.onLocationUpdate((event) => {
      if (endedRef.current) return;
      const { latitude, longitude, deltaMeters = 0, currentPaceText: paceText } = event;
      const coord = { latitude, longitude };
      if (!isPausedRef.current) checkOffCourse(coord);

      if (!isPausedRef.current && deltaMeters > 0) {
        distanceMetersRef.current += deltaMeters;
        setDistanceMeters(distanceMetersRef.current);
        setCurrentPaceText(paceText || '--:--/km');

        routeCoordinatesRef.current = [...routeCoordinatesRef.current, coord];
        setRouteCoordinates(routeCoordinatesRef.current);

        // 5초 debounce 세션 저장
        if (sessionSaveTimerRef.current) clearTimeout(sessionSaveTimerRef.current);
        sessionSaveTimerRef.current = setTimeout(() => {
          runningTrackingSessionService.update({
            distanceMeters: distanceMetersRef.current,
            totalPausedMs: totalPausedMsRef.current,
            isPaused: isPausedRef.current,
            pauseStartedAtMs: pauseStartedAtMsRef.current,
            lastCoord: coord,
          }).catch(() => {});
          sessionSaveTimerRef.current = null;
        }, 5000);
      }
    });

    const errorSub = nativeRunningService.onTrackingError((event) => {
      console.warn('⚠️ 네이티브 러닝 추적 오류:', event?.message);
    });

    return () => {
      locationSub.remove();
      errorSub.remove();
    };
  }, [hasStartedRun]);

  // ─── 화면 진입 시 중단된 세션 복구 ──────────────────────────────────────
  useEffect(() => {
    const checkForRecovery = async () => {
      const savedSession = await runningTrackingSessionService.load();
      if (!savedSession) return;

      const {
        sessionId,
        startedAtMs,
        totalPausedMs = 0,
        distanceMeters: savedDistance = 0,
        isPaused: wasPaused = false,
        lastCoord,
        followCourse: savedCourse = null,
      } = savedSession;

      const elapsedMin = Math.floor((Date.now() - startedAtMs - totalPausedMs) / 60000);
      Alert.alert(
        '러닝 기록 복구',
        `중단된 러닝이 있습니다.\n경과 시간: 약 ${elapsedMin}분\n누적 거리: ${(savedDistance / 1000).toFixed(2)}km\n\n이어서 기록하시겠어요?`,
        [
          {
            text: '삭제하고 새로 시작',
            style: 'destructive',
            onPress: async () => {
              await runningTrackingSessionService.clear();
              await nativeRunningService.stopTracking().catch(() => {});
            },
          },
          {
            text: '이어서 기록',
            onPress: async () => {
              isRecoveryActiveRef.current = true;
              followCourseRef.current = savedCourse;
              setFollowCourse(savedCourse);

              activeSessionIdRef.current = sessionId;
              runStartedAtMsRef.current = startedAtMs;
              startTimeRef.current = new Date(startedAtMs);
              totalPausedMsRef.current = totalPausedMs;
              distanceMetersRef.current = savedDistance;
              setDistanceMeters(savedDistance);
              endedRef.current = false;
              setIsRunFinished(false);
              isPausedRef.current = wasPaused;
              setIsPaused(wasPaused);
              pauseStartedAtMsRef.current = wasPaused ? Date.now() : null;

              if (lastCoord) {
                routeCoordinatesRef.current = [lastCoord];
                setRouteCoordinates([lastCoord]);
                setMapRouteCoordinates([lastCoord]);
                setPreStartCurrentLocation(lastCoord);
              }

              await nativeRunningService.startTracking();
              if (wasPaused) await nativeRunningService.pauseTracking();

              setIsGpsPreparing(false);
              setHasStartedRun(true);
            },
          },
        ]
      );
    };

    checkForRecovery().catch(() => {});
  }, []);

  // ─── GPS 준비 ─────────────────────────────────────────────────────────────
  useEffect(() => {
    const prepareGps = async () => {
      setIsGpsPreparing(true);

      const permission = await Location.getForegroundPermissionsAsync();
      if (!permission.granted) {
        const requested = await Location.requestForegroundPermissionsAsync();
        if (!requested.granted) {
          setIsGpsPreparing(false);
          Alert.alert('권한 필요', '러닝 기록을 위해 위치 권한이 필요합니다.', [
            { text: '확인', onPress: () => navigation.goBack() },
          ]);
          return;
        }
      }

      const initialPosition = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      latestGpsCoordRef.current = {
        latitude: initialPosition.coords.latitude,
        longitude: initialPosition.coords.longitude,
      };
      latestGpsTimestampRef.current = initialPosition.timestamp || Date.now();

      if (isRecoveryActiveRef.current) {
        setIsGpsPreparing(false);
        return;
      }

      try {
        const bgPermission = await Location.getBackgroundPermissionsAsync();
        setBgPermissionGranted(!!bgPermission?.granted);
      } catch {
        setBgPermissionGranted(false);
      }

      setPreStartCurrentLocation(latestGpsCoordRef.current);
      setIsGpsPreparing(false);
      handleGpsReadyFeedback();
    };

    prepareGps().catch((error) => {
      console.error('❌ GPS 준비 실패:', error);
      setIsGpsPreparing(false);
      Alert.alert('오류', 'GPS 수신을 시작하지 못했습니다. 다시 시도해주세요.');
    });

    return () => {
      if (gpsReadyFeedbackTimerRef.current) {
        clearTimeout(gpsReadyFeedbackTimerRef.current);
        gpsReadyFeedbackTimerRef.current = null;
      }
      if (sessionSaveTimerRef.current) {
        clearTimeout(sessionSaveTimerRef.current);
        sessionSaveTimerRef.current = null;
      }
      nativeRunningService.stopTracking().catch(() => {});
    };
  }, [navigation]);

  // ─── 러닝 시작 ────────────────────────────────────────────────────────────
  const startRunTracking = async () => {
    if (hasStartedRun || isGpsPreparing || isStartingRun) return;
    setIsStartingRun(true);
    const sessionStartMs = Date.now();
    try {
      const cachedCoord = latestGpsCoordRef.current;
      const cachedTimestamp = Number(latestGpsTimestampRef.current || 0);
      const isFreshCachedCoord = (
        cachedCoord
        && Number.isFinite(cachedTimestamp)
        && sessionStartMs - cachedTimestamp <= GPS_START_CACHE_MAX_AGE_MS
      );

      let initialCoord = isFreshCachedCoord ? cachedCoord : null;

      if (!initialCoord) {
        try {
          const refreshedPosition = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
            timeout: 1800,
            maximumAge: 8000,
          });
          if (refreshedPosition?.coords) {
            initialCoord = {
              latitude: refreshedPosition.coords.latitude,
              longitude: refreshedPosition.coords.longitude,
            };
          }
        } catch {
          // 짧은 재조회 실패 시 마지막 알려진 좌표 사용
        }
      }

      if (!initialCoord) {
        const fallbackPosition = await Location.getLastKnownPositionAsync({
          maxAge: 20000,
          requiredAccuracy: 120,
        });
        if (fallbackPosition?.coords) {
          initialCoord = {
            latitude: fallbackPosition.coords.latitude,
            longitude: fallbackPosition.coords.longitude,
          };
        }
      }

      if (!initialCoord) throw new Error('START_POSITION_UNAVAILABLE');

      // 백그라운드 권한 확인 (네이티브 모듈의 allowsBackgroundLocationUpdates 에 필요)
      const bgPermission = await Location.getBackgroundPermissionsAsync();
      if (!bgPermission?.granted) {
        setBgPermissionGranted(false);
        Alert.alert(
          '백그라운드 위치 권한 필요',
          '화면이 꺼진 상태에서도 정확한 거리/경로 측정을 위해 위치 권한을 "항상 허용"으로 설정해주세요.',
          [
            { text: '취소', style: 'cancel' },
            { text: '설정으로 이동', onPress: () => Linking.openSettings() },
          ]
        );
        return;
      }
      setBgPermissionGranted(true);

      // 상태 초기화
      endedRef.current = false;
      setIsRunFinished(false);
      setIsPaused(false);
      isPausedRef.current = false;
      setElapsedSeconds(0);
      setDistanceMeters(0);
      setCurrentPaceText('--:--/km');
      distanceMetersRef.current = 0;
      totalPausedMsRef.current = 0;
      pauseStartedAtMsRef.current = null;
      runStartedAtMsRef.current = sessionStartMs;
      startTimeRef.current = new Date(sessionStartMs);
      routeCoordinatesRef.current = [initialCoord];
      setRouteCoordinates([initialCoord]);
      setMapRouteCoordinates([initialCoord]);
      setPreStartCurrentLocation(initialCoord);
      activeSessionIdRef.current = `run-${sessionStartMs}`;

      await runningTrackingSessionService.save({
        sessionId: activeSessionIdRef.current,
        startedAtMs: sessionStartMs,
        totalPausedMs: 0,
        distanceMeters: 0,
        isPaused: false,
        pauseStartedAtMs: null,
        lastCoord: initialCoord,
        followCourse: followCourseRef.current,
      });

      // 네이티브 모듈 시작 (포그라운드+백그라운드 CLLocationManager)
      await nativeRunningService.startTracking();
      setHasStartedRun(true);
    } catch (error) {
      console.error('❌ 러닝 시작 실패:', error);
      Alert.alert('오류', '러닝 시작에 실패했습니다. GPS 상태를 확인 후 다시 시도해주세요.');
    } finally {
      setIsStartingRun(false);
    }
  };

  const waitMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const handleStartRun = async () => {
    if (hasStartedRun || isGpsPreparing || isStartingRun || startCountdownNumber !== null) return;
    for (let value = 3; value >= 1; value -= 1) {
      setStartCountdownNumber(value);
      await waitMs(START_COUNTDOWN_INTERVAL_MS);
    }
    setStartCountdownNumber(null);
    await startRunTracking();
  };

  const handlePauseResume = () => {
    if (isGpsPreparing || !hasStartedRun) return;
    setIsPaused((prev) => {
      const next = !prev;
      isPausedRef.current = next;
      if (next) {
        pauseStartedAtMsRef.current = Date.now();
        setCurrentPaceText('--:--/km');
        nativeRunningService.pauseTracking().catch(() => {});
      } else {
        if (pauseStartedAtMsRef.current) {
          totalPausedMsRef.current += Date.now() - pauseStartedAtMsRef.current;
          pauseStartedAtMsRef.current = null;
        }
        nativeRunningService.resumeTracking().catch(() => {});
      }
      runningTrackingSessionService.update({
        isPaused: next,
        pauseStartedAtMs: next ? pauseStartedAtMsRef.current : null,
        totalPausedMs: totalPausedMsRef.current,
      }).catch(() => {});
      return next;
    });
  };


  const buildFinalizedRunData = async () => {
    const endTime = new Date();
    const endMs = endTime.getTime();
    const inProgressPauseMs = (isPausedRef.current && pauseStartedAtMsRef.current)
      ? endMs - pauseStartedAtMsRef.current
      : 0;
    const duration = Math.max(
      0,
      Math.floor((endMs - (runStartedAtMsRef.current || endMs) - totalPausedMsRef.current - inProgressPauseMs) / 1000)
    );
    setElapsedSeconds(duration);
    const calories = estimateCalories(duration);
    let finalRouteCoordinates = [...routeCoordinatesRef.current];

    try {
      const finalPosition = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
        timeout: 4000,
      });
      if (finalPosition?.coords) {
        const finalCoord = {
          latitude: finalPosition.coords.latitude,
          longitude: finalPosition.coords.longitude,
        };
        const lastCoord = finalRouteCoordinates[finalRouteCoordinates.length - 1];
        if (!lastCoord || calcDistanceMeters(lastCoord, finalCoord) > 3) {
          finalRouteCoordinates = [...finalRouteCoordinates, finalCoord];
          routeCoordinatesRef.current = finalRouteCoordinates;
          setRouteCoordinates(finalRouteCoordinates);
          setMapRouteCoordinates(finalRouteCoordinates);
        }
      }
    } catch {
      // 마지막 좌표 확보 실패 시 기존 추적값 사용
    }

    const refDistance = Math.max(0, Number(distanceMetersRef.current || 0));
    const pathDistance = calcPathDistanceMeters(finalRouteCoordinates);
    let finalDistanceMeters = Math.max(refDistance, pathDistance);

    if (finalDistanceMeters < 1 && duration >= 15 && finalRouteCoordinates.length >= 2) {
      const firstCoord = finalRouteCoordinates[0];
      const lastCoord = finalRouteCoordinates[finalRouteCoordinates.length - 1];
      const displacement = calcDistanceMeters(firstCoord, lastCoord);
      if (displacement > 5) finalDistanceMeters = displacement;
    }

    distanceMetersRef.current = finalDistanceMeters;
    setDistanceMeters(finalDistanceMeters);

    const pace = formatPace(finalDistanceMeters, duration);
    const workoutPayload = {
      startDate: startTimeRef.current,
      endDate: endTime,
      distance: Math.max(0, finalDistanceMeters),
      calories,
      routeCoordinates: finalRouteCoordinates,
    };

    return {
      endTime,
      duration,
      pace,
      finalDistanceMeters,
      calories,
      finalRouteCoordinates,
      workoutPayload,
      result: {
        distance: formatDistance(finalDistanceMeters),
        pace,
        duration: formatDuration(duration),
        durationText: formatDurationShort(duration),
      },
    };
  };

  const handleSaveRunRecord = async () => {
    if (!pendingFinishData || isSavingRun) return;
    setIsSavingRun(true);

    const { endTime, duration, pace, finalDistanceMeters, calories, finalRouteCoordinates, workoutPayload, result } = pendingFinishData;

    let saveStatus = 'success';
    try {
      await runOnRunningService.addRecord({
        id: `runon-${startTimeRef.current.getTime()}`,
        startTime: startTimeRef.current.toISOString(),
        endTime: endTime.toISOString(),
        distanceMeters: finalDistanceMeters,
        durationSeconds: duration,
        pace,
        duration: formatDurationShort(duration),
        calories,
        routeCoordinates: finalRouteCoordinates,
      });
    } catch (error) {
      console.error('❌ RunOn 로컬 기록 저장 실패:', error);
    }

    runningStatsService.clearCache(); // 홈·통계·결과 화면의 주간 거리에 방금 기록이 바로 잡히게

    try {
      await appleFitnessService.saveWorkout(workoutPayload);
    } catch (error) {
      console.error('❌ HealthKit 저장 실패:', error);
      saveStatus = 'failed';
    }

    setIsSavingRun(false);
    setShowFinishConfirmModal(false);
    setPendingFinishData(null);

    navigation.replace('RunningResult', {
      result,
      workoutPayload: {
        ...workoutPayload,
        startDate: workoutPayload.startDate.toISOString(),
        endDate: workoutPayload.endDate.toISOString(),
      },
      saveStatus,
      // 따라 달린 코스의 가게 근처를 실제로 지났으면 결과 화면에서 코스 후기를 권한다
      coursePlace: followCourse?.place && passesNear(finalRouteCoordinates, getItemCoords(followCourse.place))
        ? followCourse.place : null,
      recordId: `runon-${startTimeRef.current.getTime()}`,
    });
  };

  const handleDiscardRunRecord = () => {
    Alert.alert('기록을 삭제할까요?', '저장하지 않은 러닝 기록은 되돌릴 수 없어요.', [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: () => {
          setShowFinishConfirmModal(false);
          setPendingFinishData(null);
          navigation.goBack();
        },
      },
    ]);
  };

  const handleEnd = async () => {
    if (isGpsPreparing || !hasStartedRun) return;
    if (endedRef.current) return;
    endedRef.current = true;
    setIsRunFinished(true);
    if (sessionSaveTimerRef.current) {
      clearTimeout(sessionSaveTimerRef.current);
      sessionSaveTimerRef.current = null;
    }
    await nativeRunningService.stopTracking().catch(() => {});
    await runningTrackingSessionService.clear().catch(() => {});
    const finalizedData = await buildFinalizedRunData();
    setPendingFinishData(finalizedData);
    setShowFinishConfirmModal(true);
  };

  // 종료 버튼: 누르고 있는 동안 채워지고, 다 차면 종료. 중간에 떼면 되돌린다
  const handleHoldStart = () => {
    setShowHoldHint(false);
    Animated.timing(holdAnim, { toValue: 1, duration: HOLD_TO_END_MS, useNativeDriver: false })
      .start(({ finished }) => { if (finished) handleEnd(); });
  };
  const handleHoldCancel = () => {
    if (endedRef.current) return;
    holdAnim.stopAnimation();
    holdAnim.setValue(0);
    setShowHoldHint(true);
  };

  const statusLabel = !hasStartedRun
    ? (isGpsPreparing ? '위치 확인 중' : '위치를 잡았어요')
    : (isPaused ? '일시정지됨' : '측정 중');
  const heroDistance = splitDistance(distanceMeters);

  // 코스 알약: 시작 전 → 출발 지점까지, 달리는 중 → 남은 거리, 벗어나면 노란색 안내
  const courseProgress = followCourse ? getCourseProgress(mapCurrentLocation, followCourse.route) : null;
  const courseOff = !!courseProgress && hasStartedRun && reachedCourseRef.current && courseProgress.offMeters > OFF_COURSE_M;
  let courseLabel = '';
  if (followCourse) {
    const courseKm = `${(followCourse.distanceMeters / 1000).toFixed(1)}km`;
    if (!courseProgress) courseLabel = `${followCourse.authorName} 님의 코스 ${courseKm}`;
    else if (!hasStartedRun) courseLabel = `${followCourse.authorName} 님의 코스 ${courseKm} · 코스까지 ${formatDistanceLabel(courseProgress.offMeters)}`;
    else if (courseOff) courseLabel = `코스에서 ${formatDistanceLabel(courseProgress.offMeters)} 벗어났어요`;
    else if (!reachedCourseRef.current) courseLabel = `코스까지 ${formatDistanceLabel(courseProgress.offMeters)}`;
    else courseLabel = `코스 남은 거리 ${(courseProgress.remainingMeters / 1000).toFixed(1)}km`;
  }
  const coursePlaceCoords = followCourse ? getItemCoords(followCourse.place) : null;
  const week = weekProgress({ weekMeters: weekDistanceMeters, goalKm: weeklyGoalKm });
  const bottomModalTranslateY = startTransitionAnim.interpolate({ inputRange: [0, 1], outputRange: [6, 0] });
  const bottomModalOpacity = startTransitionAnim.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] });

  return (
    <View style={styles.container}>
      <View style={styles.fullMapWrap}>
        <MapView
          ref={runningMapRef}
          provider={PROVIDER_DEFAULT}
          style={styles.runningMapWebView}
          initialRegion={{
            latitude: preStartCurrentLocation?.latitude ?? 37.5665,
            longitude: preStartCurrentLocation?.longitude ?? 126.9780,
            latitudeDelta: 0.005,
            longitudeDelta: 0.005,
          }}
          scrollEnabled={false}
          zoomEnabled={false}
          rotateEnabled={false}
          pitchEnabled={false}
          showsUserLocation={false}
          showsMyLocationButton={false}
          showsCompass={false}
          mapType="standard"
          userInterfaceStyle={isDark ? 'dark' : 'light'}
          onMapReady={() => setRunningMapReady(true)}
        >
          {followCourse?.route?.length >= 2 && (
            <Polyline
              coordinates={followCourse.route}
              strokeColor={isDark ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.32)'}
              strokeWidth={6}
              lineCap="round"
              lineJoin="round"
            />
          )}
          {coursePlaceCoords && (
            <Marker coordinate={coursePlaceCoords} tracksViewChanges={false} anchor={{ x: 0.5, y: 0.5 }}>
              <View style={styles.coursePlaceMarker} />
            </Marker>
          )}
          {mapCoords.length >= 2 && (
            <Polyline
              coordinates={mapCoords}
              strokeColor="#3AF8FF"
              strokeWidth={5}
              lineCap="round"
              lineJoin="round"
            />
          )}
          {mapCoords.length >= 1 && (
            <Marker coordinate={mapCoords[0]} tracksViewChanges={false} anchor={{ x: 0.5, y: 0.5 }}>
              <View style={styles.runMarkerStart} />
            </Marker>
          )}
          {isRunFinished && mapCoords.length >= 1 && (
            <Marker coordinate={mapCoords[mapCoords.length - 1]} tracksViewChanges={false} anchor={{ x: 0.5, y: 0.5 }}>
              <View style={styles.runMarkerEnd} />
            </Marker>
          )}
          {mapCurrentLocation && (
            <Marker coordinate={mapCurrentLocation} tracksViewChanges={false} anchor={{ x: 0.5, y: 0.5 }}>
              <View style={styles.runMarkerCurrent} />
            </Marker>
          )}
        </MapView>
      </View>

      {(isGpsPreparing || showGpsReadyFeedback) && (
        <View style={styles.mapLoadingOverlay} pointerEvents="box-none">
          {isGpsPreparing ? (
            <View style={styles.gpsPreparingGlassCard}>
              <Text style={styles.gpsPreparingText}>위치 확인 중</Text>
              <View style={styles.gpsLoadingDotsRow}>
                {gpsDotAnimValuesRef.current.map((value, index) => (
                  <Animated.View
                    key={`gps-loading-dot-${index}`}
                    style={[
                      styles.gpsLoadingDot,
                      {
                        transform: [{
                          scale: value.interpolate({
                            inputRange: [0, 1],
                            outputRange: [1, 1.35],
                          }),
                        }],
                        backgroundColor: value.interpolate({
                          inputRange: [0, 1],
                          outputRange: ['#FFFFFF', colors.PRIMARY],
                        }),
                      },
                    ]}
                  />
                ))}
              </View>
            </View>
          ) : (
            <View style={styles.gpsReadyFeedbackWrap}>
              <Ionicons name="checkmark-circle" size={42} color={colors.PRIMARY} />
              <Text style={styles.gpsReadyFeedbackText}>GPS 수신 완료</Text>
            </View>
          )}
        </View>
      )}

      {!bgPermissionGranted && hasStartedRun && !isRunFinished && (
        <TouchableOpacity
          style={[styles.bgPermissionWarning, { top: insets.top + (followCourse ? 104 : 60) }]}
          onPress={() => Linking.openSettings()}
          activeOpacity={0.8}
        >
          <Ionicons name="warning-outline" size={15} color="#FF9F0A" style={{ marginRight: 5 }} />
          <Text style={styles.bgPermissionWarningText}>
            화면 OFF 시 거리 측정 불가 — 설정에서 위치 권한을 <Text style={{ fontWeight: '800' }}>"항상 허용"</Text>으로 변경해주세요
          </Text>
        </TouchableOpacity>
      )}

      <View style={[styles.topBar, { top: insets.top + 8 }]} pointerEvents="box-none">
        {hasStartedRun ? (
          <View style={styles.closeSpacer} />
        ) : (
          <TouchableOpacity
            style={styles.closeButton}
            onPress={() => navigation.goBack()}
            disabled={isStartingRun || startCountdownNumber !== null}
            accessibilityRole="button"
            accessibilityLabel="닫기"
          >
            <Ionicons name="close" size={22} color={colors.TEXT} />
          </TouchableOpacity>
        )}
        <View style={[styles.statusChip, isPaused && styles.statusChipPaused]}>
          {isPaused
            ? <Ionicons name="pause" size={12} color={styles.statusTextPaused.color} />
            : <View style={styles.statusDot} />}
          <Text style={[styles.statusText, isPaused && styles.statusTextPaused]}>{statusLabel}</Text>
        </View>
        <View style={styles.closeSpacer} />
      </View>

      {!!courseLabel && !isRunFinished && (
        <View style={[styles.courseChipWrap, { top: insets.top + 60 }]} pointerEvents="none">
          <View style={[styles.statusChip, courseOff && styles.statusChipPaused]} accessibilityLiveRegion="polite">
            <Ionicons name={courseOff ? 'warning-outline' : 'navigate-outline'} size={13} color={courseOff ? styles.statusTextPaused.color : colors.TEXT} />
            <Text style={[styles.statusText, courseOff && styles.statusTextPaused]} numberOfLines={1}>{courseLabel}</Text>
          </View>
        </View>
      )}

      <Animated.View
        style={[
          styles.bottomModal,
          {
            opacity: bottomModalOpacity,
            transform: [{ translateY: bottomModalTranslateY }],
          },
        ]}
      >
        {!hasStartedRun ? (
          <>
            <View style={styles.weekBlock}>
              <View style={styles.weekRow}>
                <Text style={styles.weekLabel}>이번 주 달린 거리</Text>
                <Text style={styles.weekValue}>
                  {week.totalKm.toFixed(1)}<Text style={styles.weekGoal}> / {weeklyGoalKm} km</Text>
                </Text>
              </View>
              <View style={styles.track}>
                <View style={[styles.trackFill, { width: `${week.ratio * 100}%` }]} />
              </View>
            </View>
            <TouchableOpacity
              style={[
                styles.startButton,
                (isGpsPreparing || isStartingRun || startCountdownNumber !== null) && styles.disabledActionButton,
              ]}
              onPress={handleStartRun}
              disabled={isGpsPreparing || isStartingRun || startCountdownNumber !== null}
            >
              {isStartingRun ? (
                <ActivityIndicator size="small" color={colors.ON_PRIMARY} />
              ) : (
                <>
                  <Ionicons name="play" size={20} color={colors.ON_PRIMARY} />
                  <Text style={styles.startButtonText}>러닝 시작</Text>
                </>
              )}
            </TouchableOpacity>
            <Text style={styles.hintText}>누르면 3초 뒤에 측정을 시작해요</Text>
          </>
        ) : (
          <>
            <View style={styles.heroWrap} accessible accessibilityLabel={`거리 ${heroDistance.value}${heroDistance.unit}`}>
              <Text style={styles.heroLabel}>거리</Text>
              <View style={styles.heroRow}>
                <Text style={[styles.heroValue, isPaused && styles.heroValuePaused]} numberOfLines={1} adjustsFontSizeToFit>
                  {heroDistance.value}
                </Text>
                <Text style={styles.heroUnit}>{heroDistance.unit}</Text>
              </View>
            </View>
            <View style={styles.metricRow}>
              <View style={styles.metricItem}>
                <Text style={[styles.metricValue, isPaused && styles.metricValuePaused]} numberOfLines={1} adjustsFontSizeToFit>
                  {formatDuration(elapsedSeconds)}
                </Text>
                <Text style={styles.metricLabel}>{isPaused ? '시간 (멈춤)' : '시간'}</Text>
              </View>
              <View style={styles.metricItem}>
                <Text style={styles.metricValue} numberOfLines={1} adjustsFontSizeToFit>{paceDisplay(currentPaceText)}</Text>
                <Text style={styles.metricLabel}>현재 페이스</Text>
              </View>
              <View style={styles.metricItem}>
                <Text style={styles.metricValue} numberOfLines={1} adjustsFontSizeToFit>{paceDisplay(averagePaceText)}</Text>
                <Text style={styles.metricLabel}>평균 페이스</Text>
              </View>
            </View>
            <View style={styles.actionRow}>
              {/* 종료하면 이어 달릴 수 없어서 길게 눌러야 끝난다. VoiceOver는 활성화 동작으로 바로 종료 */}
              <Pressable
                style={[styles.holdButton, isRunFinished && styles.disabledActionButton]}
                onPressIn={handleHoldStart}
                onPressOut={handleHoldCancel}
                disabled={isRunFinished}
                accessibilityRole="button"
                accessibilityLabel="러닝 종료"
                accessibilityHint="1초 동안 누르고 있으면 러닝을 종료합니다"
                accessibilityActions={[{ name: 'activate' }]}
                onAccessibilityAction={handleEnd}
              >
                <Animated.View
                  style={[
                    styles.holdFill,
                    { width: holdAnim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) },
                  ]}
                />
                <Ionicons name="stop" size={16} color={colors.TEXT} />
                <Text style={styles.holdButtonText}>길게 눌러 종료</Text>
              </Pressable>
              <TouchableOpacity
                style={[isPaused ? styles.resumeButton : styles.pauseButton, isRunFinished && styles.disabledActionButton]}
                onPress={handlePauseResume}
                disabled={isRunFinished}
              >
                <Ionicons
                  name={isPaused ? 'play' : 'pause'}
                  size={20}
                  color={isPaused ? colors.ON_PRIMARY : colors.BACKGROUND}
                />
                <Text style={isPaused ? styles.resumeButtonText : styles.pauseButtonText}>
                  {isPaused ? '이어 달리기' : '일시정지'}
                </Text>
              </TouchableOpacity>
            </View>
            {showHoldHint && <Text style={styles.hintText}>종료하려면 1초 동안 누르고 있어 주세요</Text>}
          </>
        )}
      </Animated.View>

      {startCountdownNumber !== null && (
        <View style={styles.startCountdownOverlay} pointerEvents="auto">
          <View style={styles.startCountdownCard}>
            <Text style={styles.startCountdownNumber}>{startCountdownNumber}</Text>
          </View>
        </View>
      )}

      <Modal visible={showFinishConfirmModal} animationType="fade" onRequestClose={handleDiscardRunRecord}>
        <View style={[styles.finishScreen, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 8 }]}>
          <RunSummary
            title="수고했어요"
            startDate={startTimeRef.current}
            distanceMeters={pendingFinishData?.finalDistanceMeters}
            durationText={pendingFinishData?.result?.duration}
            paceText={pendingFinishData?.result?.pace}
            calories={pendingFinishData?.calories}
            routeCoordinates={pendingFinishData?.finalRouteCoordinates}
          />
          <TouchableOpacity
            style={[styles.finishSaveButton, isSavingRun && styles.disabledActionButton]}
            onPress={handleSaveRunRecord}
            disabled={isSavingRun}
          >
            {isSavingRun ? (
              <ActivityIndicator size="small" color={colors.ON_PRIMARY} />
            ) : (
              <Text style={styles.finishSaveButtonText}>기록 저장</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity style={styles.finishDeleteButton} onPress={handleDiscardRunRecord} disabled={isSavingRun}>
            <Text style={styles.finishDeleteButtonText}>저장하지 않고 삭제</Text>
          </TouchableOpacity>
        </View>
      </Modal>

    </View>
  );
};

const createStyles = (colors, isDark) => {
  const panelBg = isDark ? 'rgba(24,27,32,0.97)' : 'rgba(255,255,255,0.97)';
  const warn = isDark ? '#FFB800' : '#A86200'; // 흰 배경에서는 노랑 글자가 안 읽혀 어둡게
  const mapPlaceholder = isDark ? '#101014' : '#E8EBEE'; // 지도 타일이 뜨기 전 바탕
  const bigButton = {
    height: 64,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  };

  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.BACKGROUND,
    },
    fullMapWrap: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: mapPlaceholder,
    },
    runningMapWebView: {
      width: '100%',
      height: '100%',
      backgroundColor: mapPlaceholder,
    },
    topBar: {
      position: 'absolute',
      left: 16,
      right: 16,
      zIndex: 8, // 위치 확인 중 딤(7) 위 — 기다리는 동안에도 닫을 수 있게
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    closeButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: colors.BORDER,
      backgroundColor: panelBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    closeSpacer: {
      width: 44,
      height: 44,
    },
    statusChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      height: 36,
      paddingHorizontal: 14,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.BORDER,
      backgroundColor: panelBg,
    },
    statusChipPaused: {
      borderColor: warn,
    },
    courseChipWrap: {
      position: 'absolute',
      left: 16,
      right: 16,
      zIndex: 8,
      alignItems: 'center',
    },
    coursePlaceMarker: {
      width: 16,
      height: 16,
      borderRadius: 8,
      borderWidth: 3,
      borderColor: '#FFFFFF',
      backgroundColor: colors.MEETING_ACCENT,
    },
    statusDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.PRIMARY,
    },
    statusText: {
      color: colors.TEXT,
      fontSize: 13,
      fontWeight: '600',
    },
    statusTextPaused: {
      color: warn,
      fontWeight: '700',
    },
    bottomModal: {
      position: 'absolute',
      left: 12,
      right: 12,
      bottom: 28,
      borderRadius: 28,
      borderWidth: 1,
      borderColor: colors.BORDER,
      backgroundColor: panelBg,
      padding: 20,
      gap: 18,
      zIndex: 6,
    },
    weekBlock: {
      gap: 10,
    },
    weekRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
    },
    weekLabel: {
      color: colors.TEXT_SECONDARY,
      fontSize: 13,
    },
    weekValue: {
      color: colors.TEXT,
      fontSize: 15,
      fontWeight: '700',
      fontVariant: ['tabular-nums'],
    },
    weekGoal: {
      color: colors.TEXT_SECONDARY,
      fontWeight: '500',
    },
    track: {
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.BORDER,
      overflow: 'hidden',
    },
    trackFill: {
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.PRIMARY,
    },
    startButton: {
      ...bigButton,
      backgroundColor: colors.PRIMARY,
    },
    startButtonText: {
      color: colors.ON_PRIMARY,
      fontSize: 19,
      fontWeight: '800',
    },
    hintText: {
      color: colors.TEXT_SECONDARY,
      fontSize: 13,
      textAlign: 'center',
    },
    heroWrap: {
      alignItems: 'center',
    },
    heroLabel: {
      color: colors.TEXT_SECONDARY,
      fontSize: 13,
    },
    heroRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 6,
    },
    heroValue: {
      color: colors.TEXT,
      fontSize: 88,
      lineHeight: 92,
      fontWeight: '800',
      letterSpacing: -2,
      includeFontPadding: false, // Android: 큰 글자 위아래 여백 때문에 잘리지 않게
      fontVariant: ['tabular-nums'],
      flexShrink: 1,
    },
    heroValuePaused: {
      color: colors.TEXT_SECONDARY_STRONG,
    },
    heroUnit: {
      color: colors.TEXT_SECONDARY,
      fontSize: 22,
      fontWeight: '700',
    },
    metricRow: {
      flexDirection: 'row',
      gap: 8,
      paddingTop: 18,
      borderTopWidth: 1,
      borderTopColor: colors.BORDER,
    },
    metricItem: {
      flex: 1,
      alignItems: 'center',
      gap: 4,
    },
    metricValue: {
      color: colors.TEXT,
      fontSize: 28,
      fontWeight: '700',
      fontVariant: ['tabular-nums'],
    },
    metricValuePaused: {
      color: warn,
    },
    metricLabel: {
      color: colors.TEXT_SECONDARY,
      fontSize: 12,
    },
    actionRow: {
      flexDirection: 'row',
      gap: 10,
    },
    holdButton: {
      ...bigButton,
      flex: 1,
      borderWidth: 1,
      borderColor: colors.BORDER,
      backgroundColor: colors.SURFACE,
      overflow: 'hidden',
    },
    holdFill: {
      position: 'absolute',
      left: 0,
      top: 0,
      bottom: 0,
      backgroundColor: isDark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.14)',
    },
    holdButtonText: {
      color: colors.TEXT,
      fontSize: 16,
      fontWeight: '700',
    },
    pauseButton: {
      ...bigButton,
      flex: 1.2,
      backgroundColor: colors.TEXT,
    },
    pauseButtonText: {
      color: colors.BACKGROUND,
      fontSize: 18,
      fontWeight: '800',
    },
    resumeButton: {
      ...bigButton,
      flex: 1.2,
      backgroundColor: colors.PRIMARY,
    },
    resumeButtonText: {
      color: colors.ON_PRIMARY,
      fontSize: 18,
      fontWeight: '800',
    },
    disabledActionButton: {
      opacity: 0.45,
    },
    runMarkerCurrent: {
      width: 16,
      height: 16,
      borderRadius: 8,
      backgroundColor: '#3AF8FF', // intentional: GPS map marker accent color — keep
      borderWidth: 2.5,
      borderColor: '#fff',
    },
    runMarkerStart: {
      width: 14,
      height: 14,
      borderRadius: 7,
      backgroundColor: '#00C853', // intentional: map start marker green — keep
      borderWidth: 2,
      borderColor: '#fff',
    },
    runMarkerEnd: {
      width: 14,
      height: 14,
      borderRadius: 7,
      backgroundColor: '#FF3B30', // intentional: map end marker red — keep
      borderWidth: 2,
      borderColor: '#fff',
    },
    mapLoadingOverlay: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(16,16,20,0.5)', // intentional: fullscreen dim overlay on map — keep
      zIndex: 7,
      paddingHorizontal: 18,
    },
    gpsPreparingGlassCard: {
      alignItems: 'center',
      justifyContent: 'center',
      width: 190,
      minHeight: 76,
      borderRadius: 20,
      backgroundColor: 'rgba(20,20,24,0.45)', // intentional: dark glass card over map — keep
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.12)',
      paddingHorizontal: 20,
      paddingVertical: 14,
      shadowColor: '#000',
      shadowOpacity: 0.28,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 8 },
    },
    gpsPreparingText: {
      fontSize: 17,
      fontWeight: '700',
      color: '#ECFCFF', // intentional: light text on immersive dark glass overlay — keep
      marginBottom: 10,
    },
    gpsLoadingDotsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    gpsLoadingDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: '#FFFFFF', // intentional: dot on immersive overlay — keep (animated to PRIMARY in JSX)
    },
    gpsReadyFeedbackWrap: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    gpsReadyFeedbackText: {
      marginTop: 6,
      color: '#D8FCFF', // intentional: light text on immersive map overlay — keep
      fontSize: 13,
      fontWeight: '700',
      textAlign: 'center',
    },
    bgPermissionWarning: {
      position: 'absolute',
      left: 14,
      right: 14,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: 'rgba(40,32,0,0.92)', // intentional: semantic amber warning — keep
      borderWidth: 1,
      borderColor: '#FF9F0A', // intentional: amber warning border — keep
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 9,
      zIndex: 10,
    },
    bgPermissionWarningText: {
      flex: 1,
      color: '#FFD966', // intentional: amber warning text — keep
      fontSize: 11.5,
      lineHeight: 16,
    },
    startCountdownOverlay: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(8,8,12,0.42)', // intentional: fullscreen countdown dim — keep
      zIndex: 11,
    },
    startCountdownCard: {
      width: 104,
      height: 104,
      borderRadius: 30,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(20,20,24,0.72)', // intentional: dark glass card over map — keep
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.16)',
    },
    startCountdownNumber: {
      color: '#FFFFFF', // intentional: white number on dark glass overlay — keep
      fontSize: 52,
      fontWeight: '800',
      letterSpacing: 0.5,
    },
    finishScreen: {
      flex: 1,
      backgroundColor: colors.BACKGROUND,
      paddingHorizontal: 20,
    },
    finishSaveButton: {
      height: 60,
      borderRadius: 18,
      backgroundColor: colors.PRIMARY,
      alignItems: 'center',
      justifyContent: 'center',
    },
    finishSaveButtonText: {
      color: colors.ON_PRIMARY,
      fontSize: 18,
      fontWeight: '800',
    },
    finishDeleteButton: {
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
    },
    finishDeleteButtonText: {
      color: colors.TEXT_SECONDARY,
      fontSize: 15,
      fontWeight: '600',
    },
  });
};

export default RunningTrackerScreen;
