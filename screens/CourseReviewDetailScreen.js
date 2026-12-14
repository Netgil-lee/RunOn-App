import React, { useMemo } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, Alert, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import MapView, { Marker, Polyline, PROVIDER_DEFAULT } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { calcRegion } from '../components/RouteMap';
import RunningTypeIcon from '../components/RunningTypeIcon';
import courseReviewService from '../services/courseReviewService';
import reportService from '../services/reportService';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { getItemCoords } from '../utils/mapSheetList';
import { toCoords, parseBenefitMinKm } from '../utils/courseGeo';
import { getRunningType } from '../utils/runningType';
import { formatKm, formatDurationLabel, formatPaceLabel } from '../utils/runningStats';

const MAP_HEIGHT = Math.round(Dimensions.get('window').height * 0.46);
const REPORT_REASONS = ['광고·홍보', '욕설·비방', '가게와 관계없는 코스'];

/**
 * 코스 후기 상세. 위쪽 지도는 두 손가락으로 확대·이동할 수 있다.
 * params: { review, place, placeType }
 */
const CourseReviewDetailScreen = ({ navigation, route }) => {
  const { review, place } = route.params;
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const { user } = useAuth();

  const coords = useMemo(() => toCoords(review.route), [review.route]);
  const placeCoords = getItemCoords(place);
  const type = getRunningType(review.runningType);
  const isMine = review.authorId === user?.uid;
  const minKm = parseBenefitMinKm(place?.runningCertificationBenefit);
  const meetsBenefit = minKm != null && review.distanceMeters >= minKm * 1000;
  const secPerKm = review.distanceMeters > 0 ? review.durationSeconds / (review.distanceMeters / 1000) : 0;

  const handleDelete = () => {
    Alert.alert('코스 후기를 삭제할까요?', '삭제하면 되돌릴 수 없어요.', [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: async () => {
          try {
            await courseReviewService.remove(review.id);
            navigation.goBack();
          } catch (error) {
            Alert.alert('삭제하지 못했어요', '잠시 후 다시 시도해 주세요.');
          }
        },
      },
    ]);
  };

  const handleReport = () => {
    Alert.alert('신고 사유를 골라 주세요', undefined, [
      ...REPORT_REASONS.map((reason) => ({
        text: reason,
        onPress: async () => {
          const result = await reportService.submitReport({
            contentType: 'courseReview',
            contentId: review.id,
            reason,
            reportedUserId: review.authorId,
          });
          Alert.alert(result.success ? '신고했어요' : '신고하지 못했어요', result.success ? '확인 후 조치할게요.' : '잠시 후 다시 시도해 주세요.');
        },
      })),
      { text: '취소', style: 'cancel' },
    ]);
  };

  const handleFollow = () => {
    navigation.navigate('RunningTracker', {
      followCourse: {
        route: coords,
        authorName: review.authorName,
        distanceMeters: review.distanceMeters,
        place: { ...place, placeType: route.params.placeType },
      },
    });
  };

  return (
    <View style={styles.container}>
      <View style={styles.mapWrap}>
        {coords.length >= 2 && (
          <MapView
            provider={PROVIDER_DEFAULT}
            style={StyleSheet.absoluteFill}
            initialRegion={calcRegion(coords)}
            rotateEnabled={false}
            pitchEnabled={false}
            showsCompass={false}
            toolbarEnabled={false}
            userInterfaceStyle={isDark ? 'dark' : 'light'}
          >
            <Polyline coordinates={coords} strokeColor="#3AF8FF" strokeWidth={5} lineCap="round" lineJoin="round" />
            {placeCoords && <Marker coordinate={placeCoords} title={place.name} pinColor={colors.MEETING_ACCENT} />}
          </MapView>
        )}
        <View style={[styles.mapButtons, { top: insets.top + 8 }]} pointerEvents="box-none">
          <TouchableOpacity style={styles.roundButton} onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="뒤로">
            <Ionicons name="chevron-back" size={22} color={colors.TEXT} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.roundButton}
            onPress={isMine ? handleDelete : handleReport}
            accessibilityRole="button"
            accessibilityLabel={isMine ? '코스 후기 삭제' : '코스 후기 신고'}
          >
            <Ionicons name={isMine ? 'trash-outline' : 'flag-outline'} size={20} color={colors.TEXT} />
          </TouchableOpacity>
        </View>
        <View style={styles.zoomHint} pointerEvents="none">
          <Text style={styles.zoomHintText}>두 손가락으로 확대해서 볼 수 있어요</Text>
        </View>
      </View>

      <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} showsVerticalScrollIndicator={false}>
        <Text style={styles.placeName} numberOfLines={1}>{place.name}</Text>
        <View style={styles.authorRow}>
          <Text style={styles.author} numberOfLines={1}>{review.authorName}</Text>
          <RunningTypeIcon type={review.runningType} size={22} />
          {type && <Text style={styles.typeName}>{type.name}</Text>}
        </View>

        <View style={styles.statRow}>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{formatKm(review.distanceMeters, 2)}km</Text>
            <Text style={styles.statLabel}>거리</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{formatDurationLabel(review.durationSeconds)}</Text>
            <Text style={styles.statLabel}>시간</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{formatPaceLabel(secPerKm)}</Text>
            <Text style={styles.statLabel}>평균 페이스</Text>
          </View>
        </View>

        {meetsBenefit && (
          <View style={styles.benefitRow}>
            <Ionicons name="checkmark-circle" size={16} color={colors.PRIMARY} />
            <Text style={styles.benefitText}>이 코스를 달리면 혜택 조건({minKm}km)을 채워요</Text>
          </View>
        )}

        {!!review.text && <Text style={styles.text}>{review.text}</Text>}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        <TouchableOpacity style={styles.followButton} onPress={handleFollow} activeOpacity={0.85}>
          <Ionicons name="play" size={18} color={colors.ON_PRIMARY} />
          <Text style={styles.followButtonText}>이 코스로 달리기</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const createStyles = (colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.BACKGROUND,
  },
  mapWrap: {
    height: MAP_HEIGHT,
    backgroundColor: colors.SURFACE,
  },
  mapButtons: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  roundButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.SURFACE,
    borderWidth: 1,
    borderColor: colors.BORDER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomHint: {
    position: 'absolute',
    bottom: 12,
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: colors.SURFACE,
  },
  zoomHintText: {
    fontSize: 12,
    color: colors.TEXT_SECONDARY_STRONG,
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    padding: 20,
    gap: 14,
  },
  placeName: {
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  author: {
    flexShrink: 1,
    fontSize: 20,
    fontFamily: 'Pretendard-Bold',
    color: colors.TEXT,
  },
  typeName: {
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
  },
  statRow: {
    flexDirection: 'row',
    gap: 8,
  },
  statCard: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: colors.CARD,
    alignItems: 'center',
    gap: 4,
  },
  statValue: {
    fontSize: 17,
    fontFamily: 'Pretendard-Bold',
    color: colors.TEXT,
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    fontSize: 12,
    color: colors.TEXT_SECONDARY,
  },
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  benefitText: {
    fontSize: 13,
    color: colors.TEXT_SECONDARY_STRONG,
  },
  text: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.TEXT,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  followButton: {
    height: 56,
    borderRadius: 16,
    backgroundColor: colors.PRIMARY,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  followButtonText: {
    fontSize: 17,
    fontFamily: 'Pretendard-Bold',
    color: colors.ON_PRIMARY,
  },
});

export default CourseReviewDetailScreen;
