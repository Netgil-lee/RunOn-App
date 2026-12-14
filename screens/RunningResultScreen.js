import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getAppleFitnessService } from '../services/getAppleFitnessService';
import RunSummary from '../components/RunSummary';
import RunningShareModal from '../components/RunningShareModal';
import useHomeSummary from '../hooks/useHomeSummary';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { weekProgress } from '../utils/runDisplay';

const RunningResultScreen = ({ navigation, route }) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { weekDistanceMeters, weeklyGoalKm, loading: weekLoading } = useHomeSummary(user);

  const result = route?.params?.result || {};
  const workoutPayload = route?.params?.workoutPayload || null;
  const coursePlace = route?.params?.coursePlace || null; // 이 코스로 달리기로 가게 근처를 달렸을 때만 온다
  const [saveStatus, setSaveStatus] = useState(route?.params?.saveStatus || 'unknown');
  const [isRetrying, setIsRetrying] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);

  const runMeters = Number(workoutPayload?.distance) || 0;
  const progress = weekProgress({ weekMeters: weekDistanceMeters, goalKm: weeklyGoalKm, runMeters });

  const handleRetry = async () => {
    if (!workoutPayload) return;
    try {
      setIsRetrying(true);
      const appleSvc = getAppleFitnessService();
      if (!appleSvc) return;
      await appleSvc.saveWorkout({
        ...workoutPayload,
        startDate: new Date(workoutPayload.startDate),
        endDate: new Date(workoutPayload.endDate),
      });
      setSaveStatus('success');
    } catch (error) {
      console.error('❌ HealthKit 저장 재시도 실패:', error);
      Alert.alert('저장 실패', '다시 시도해주세요.');
    } finally {
      setIsRetrying(false);
    }
  };

  const handleConfirm = () => {
    navigation.navigate('Main', { screen: 'MapTab' });
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 16 }]}>
      <RunSummary
        title="기록을 저장했어요"
        saved
        startDate={workoutPayload?.startDate}
        distanceMeters={runMeters}
        durationText={result.duration}
        paceText={result.pace}
        calories={workoutPayload?.calories}
        routeCoordinates={workoutPayload?.routeCoordinates}
      >
        {!weekLoading && weeklyGoalKm > 0 && (
          <View style={styles.goalCard}>
            <View style={styles.goalHeader}>
              <Text style={styles.goalTitle}>
                {progress.remainingKm > 0 ? `이번 주 목표까지 ${progress.remainingKm.toFixed(1)}km` : '이번 주 목표를 채웠어요'}
              </Text>
              <Text style={styles.goalValue}>
                {progress.totalKm.toFixed(1)}<Text style={styles.goalUnit}> / {weeklyGoalKm} km</Text>
              </Text>
            </View>
            <View style={styles.goalTrack}>
              <View style={[styles.goalFillToday, { width: `${progress.ratio * 100}%` }]} />
              <View style={[styles.goalFillEarlier, { width: `${progress.earlierRatio * 100}%` }]} />
            </View>
            <Text style={styles.goalHint}>밝은 부분이 오늘 달린 거리예요</Text>
          </View>
        )}

        {/* Apple 건강 저장은 iOS에만 있다 */}
        {Platform.OS !== 'ios' ? null : saveStatus === 'success' ? (
          <View style={styles.healthRow}>
            <Ionicons name="checkmark" size={16} color={colors.PRIMARY} />
            <Text style={styles.healthText}>Apple 건강에도 저장했어요</Text>
          </View>
        ) : (
          <View style={styles.healthFailRow}>
            <Text style={styles.healthFailText}>Apple 건강에는 저장하지 못했어요</Text>
            <TouchableOpacity style={styles.retryButton} onPress={handleRetry} disabled={isRetrying || !workoutPayload}>
              {isRetrying
                ? <ActivityIndicator size="small" color={styles.retryButtonText.color} />
                : <Text style={styles.retryButtonText}>다시 시도</Text>}
            </TouchableOpacity>
          </View>
        )}
        {coursePlace && (
          <TouchableOpacity
            style={styles.courseReviewButton}
            activeOpacity={0.85}
            onPress={() => navigation.navigate('CourseReviewUpload', {
              place: coursePlace,
              placeType: coursePlace.placeType,
              recordId: route.params.recordId,
            })}
          >
            <Ionicons name="map-outline" size={18} color={colors.TEXT} />
            <Text style={styles.courseReviewButtonText} numberOfLines={1}>{coursePlace.name}에 코스 후기 올리기</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.TEXT_SECONDARY} />
          </TouchableOpacity>
        )}
      </RunSummary>

      <View style={styles.actionRow}>
        <TouchableOpacity style={styles.shareButton} onPress={() => setShowShareModal(true)}>
          <Ionicons name="share-outline" size={18} color={colors.TEXT} />
          <Text style={styles.shareButtonText}>공유하기</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.confirmButton} onPress={handleConfirm}>
          <Text style={styles.confirmButtonText}>완료</Text>
        </TouchableOpacity>
      </View>

      {/* 러닝 피드의 공유와 같은 창. 방금 기록을 그대로 넘겨 다시 조회하지 않는다 */}
      <RunningShareModal
        visible={showShareModal}
        onClose={() => setShowShareModal(false)}
        presetWorkoutData={{
          distance: result.distance,
          pace: result.pace,
          duration: result.durationText || result.duration,
          calories: workoutPayload?.calories || 0,
          routeCoordinates: workoutPayload?.routeCoordinates || [],
        }}
      />
    </View>
  );
};

const createStyles = (colors, isDark) => {
  const warn = isDark ? '#FFB800' : '#A86200'; // 흰 배경에서는 노랑 글자가 안 읽혀 어둡게
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.BACKGROUND,
      paddingHorizontal: 20,
    },
    goalCard: {
      padding: 16,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.BORDER,
      backgroundColor: colors.CARD,
      gap: 10,
    },
    goalHeader: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
    },
    goalTitle: {
      color: colors.TEXT,
      fontSize: 14,
      fontWeight: '700',
    },
    goalValue: {
      color: colors.TEXT,
      fontSize: 14,
      fontWeight: '700',
      fontVariant: ['tabular-nums'],
    },
    goalUnit: {
      color: colors.TEXT_SECONDARY,
      fontWeight: '500',
    },
    goalTrack: {
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.BORDER,
      overflow: 'hidden',
    },
    goalFillToday: {
      ...StyleSheet.absoluteFillObject,
      right: undefined,
      backgroundColor: colors.PRIMARY,
    },
    goalFillEarlier: {
      ...StyleSheet.absoluteFillObject,
      right: undefined,
      backgroundColor: isDark ? '#1FA3A8' : '#0E9AA0',
    },
    goalHint: {
      color: colors.TEXT_SECONDARY,
      fontSize: 12,
    },
    healthRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    healthText: {
      color: colors.TEXT_SECONDARY_STRONG,
      fontSize: 13,
    },
    healthFailRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingLeft: 14,
      paddingRight: 4,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: warn,
      backgroundColor: isDark ? '#1F1A0C' : '#FFF4DC',
    },
    healthFailText: {
      flex: 1,
      color: isDark ? '#FFD966' : '#7A4A00',
      fontSize: 13,
    },
    retryButton: {
      minHeight: 44,
      minWidth: 72,
      paddingHorizontal: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    retryButtonText: {
      color: warn,
      fontSize: 14,
      fontWeight: '800',
    },
    courseReviewButton: {
      minHeight: 52,
      paddingHorizontal: 16,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.BORDER,
      backgroundColor: colors.CARD,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    courseReviewButtonText: {
      flex: 1,
      color: colors.TEXT,
      fontSize: 15,
      fontWeight: '700',
    },
    actionRow: {
      flexDirection: 'row',
      gap: 10,
    },
    shareButton: {
      flex: 1,
      height: 60,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.BORDER,
      backgroundColor: colors.SURFACE,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    shareButtonText: {
      color: colors.TEXT,
      fontSize: 17,
      fontWeight: '700',
    },
    confirmButton: {
      flex: 1.2,
      height: 60,
      borderRadius: 18,
      backgroundColor: colors.PRIMARY,
      alignItems: 'center',
      justifyContent: 'center',
    },
    confirmButtonText: {
      color: colors.ON_PRIMARY,
      fontSize: 18,
      fontWeight: '800',
    },
  });
};

export default RunningResultScreen;
