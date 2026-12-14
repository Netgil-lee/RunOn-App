import React, { useEffect, useMemo, useState } from 'react';
import {
  View, Text, TextInput, ScrollView, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, KeyboardAvoidingView, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import RouteMap from '../components/RouteMap';
import runOnRunningService from '../services/runOnRunningService';
import courseReviewService, { REVIEW_TEXT_MAX } from '../services/courseReviewService';
import contentFilterService from '../services/contentFilterService';
import firestoreService from '../services/firestoreService';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { getItemCoords } from '../utils/mapSheetList';
import { passesNear, NEAR_PLACE_RADIUS_M } from '../utils/courseGeo';
import { formatKm, formatDurationLabel } from '../utils/runningStats';

const formatDay = (iso) => {
  const date = new Date(iso);
  return `${date.getMonth() + 1}월 ${date.getDate()}일`;
};

/**
 * 코스 후기 올리기. 내 RunOn 기록 중 이 가게 근처를 지난 것만 고를 수 있다.
 * params: { place, placeType, recordId? } — recordId가 오면 그 기록을 미리 골라 둔다
 */
const CourseReviewUploadScreen = ({ navigation, route }) => {
  const { place, placeType, recordId } = route.params;
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { user } = useAuth();

  const [records, setRecords] = useState(null); // null = 불러오는 중
  const [selectedId, setSelectedId] = useState(recordId || null);
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const placeCoords = getItemCoords(place);
    // shortcut: 경로가 있는 RunOn 측정 기록만 대상. Apple 건강 기록은 경로를 따로 읽어야 해서 뺐다
    runOnRunningService.getRecentRunningWorkouts(0)
      .then((all) => setRecords(all.filter((r) => passesNear(r.routeCoordinates, placeCoords))))
      .catch(() => setRecords([]));
  }, [place]);

  const selected = records?.find((r) => r.id === selectedId) || null;

  const handleSubmit = async () => {
    if (!selected || submitting) return;
    if (contentFilterService.checkComment(text).blocked) {
      Alert.alert('올릴 수 없는 표현이 있어요', '후기 내용을 고친 뒤 다시 올려 주세요.');
      return;
    }
    setSubmitting(true);
    try {
      const profile = await firestoreService.getUserProfile(user.uid).catch(() => null);
      await courseReviewService.add({
        place,
        placeType,
        author: user,
        runningType: profile?.runningType || null,
        record: selected,
        text,
      });
      navigation.goBack();
    } catch (error) {
      console.error('❌ 코스 후기 올리기 실패:', error);
      Alert.alert('올리지 못했어요', '잠시 후 다시 시도해 주세요.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="뒤로">
          <Ionicons name="chevron-back" size={24} color={colors.TEXT} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>코스 후기 올리기</Text>
        <View style={styles.backButton} />
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={styles.placeName}>{place.name}</Text>
          <Text style={styles.notice}>
            이 가게에서 {NEAR_PLACE_RADIUS_M}m 안을 지난 기록만 올릴 수 있어요.
          </Text>

          {records === null ? (
            <ActivityIndicator color={colors.PRIMARY} style={styles.loading} />
          ) : records.length === 0 ? (
            <Text style={styles.empty}>이 가게 근처를 지난 RunOn 러닝 기록이 아직 없어요.</Text>
          ) : (
            records.map((record) => {
              const isSelected = record.id === selectedId;
              return (
                <TouchableOpacity
                  key={record.id}
                  style={[styles.record, isSelected && styles.recordSelected]}
                  onPress={() => setSelectedId(record.id)}
                  activeOpacity={0.85}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected }}
                >
                  <View style={styles.recordThumb}>
                    <RouteMap provider="svg" coordinates={record.routeCoordinates} width={72} height={56} />
                  </View>
                  <View style={styles.recordMain}>
                    <Text style={styles.recordTitle}>
                      {formatKm(record.raw.distanceMeters, 2)}km · {formatDurationLabel(record.raw.durationSeconds)}
                    </Text>
                    <Text style={styles.recordSub}>{formatDay(record.startTime)}</Text>
                  </View>
                  <Ionicons
                    name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                    size={22}
                    color={isSelected ? colors.PRIMARY : colors.TEXT_SECONDARY}
                  />
                </TouchableOpacity>
              );
            })
          )}

          <TextInput
            style={styles.input}
            value={text}
            onChangeText={setText}
            placeholder="코스는 어땠나요? 길 상태, 풍경, 달리기 좋은 시간을 알려 주세요."
            placeholderTextColor={colors.TEXT_SECONDARY}
            maxLength={REVIEW_TEXT_MAX}
            multiline
          />

          <View style={styles.warnRow}>
            <Ionicons name="alert-circle-outline" size={16} color={colors.MEETING_ACCENT} />
            <Text style={styles.warnText}>출발·도착 지점을 포함한 경로 전체가 다른 러너에게 보여요.</Text>
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity
            style={[styles.submitButton, (!selected || submitting) && styles.submitDisabled]}
            onPress={handleSubmit}
            disabled={!selected || submitting}
          >
            {submitting
              ? <ActivityIndicator size="small" color={colors.ON_PRIMARY} />
              : <Text style={styles.submitText}>올리기</Text>}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const createStyles = (colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.BACKGROUND,
  },
  flex: {
    flex: 1,
  },
  header: {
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
    fontFamily: 'Pretendard-Bold',
    color: colors.TEXT,
  },
  content: {
    padding: 20,
    gap: 12,
  },
  placeName: {
    fontSize: 20,
    fontFamily: 'Pretendard-Bold',
    color: colors.TEXT,
  },
  notice: {
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
  },
  loading: {
    marginVertical: 24,
  },
  empty: {
    paddingVertical: 24,
    fontSize: 14,
    textAlign: 'center',
    color: colors.TEXT_SECONDARY,
  },
  record: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: colors.CARD,
  },
  recordSelected: {
    borderColor: colors.PRIMARY,
  },
  recordThumb: {
    borderRadius: 10,
    backgroundColor: colors.SURFACE,
    overflow: 'hidden',
  },
  recordMain: {
    flex: 1,
    gap: 2,
  },
  recordTitle: {
    fontSize: 15,
    fontFamily: 'Pretendard-SemiBold',
    color: colors.TEXT,
  },
  recordSub: {
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
  },
  input: {
    minHeight: 110,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: colors.SURFACE,
    color: colors.TEXT,
    fontSize: 15,
    lineHeight: 21,
    textAlignVertical: 'top',
  },
  warnRow: {
    flexDirection: 'row',
    gap: 6,
  },
  warnText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: colors.TEXT_SECONDARY_STRONG,
  },
  footer: {
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  submitButton: {
    height: 56,
    borderRadius: 16,
    backgroundColor: colors.PRIMARY,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitDisabled: {
    opacity: 0.4,
  },
  submitText: {
    fontSize: 17,
    fontFamily: 'Pretendard-Bold',
    color: colors.ON_PRIMARY,
  },
});

export default CourseReviewUploadScreen;
