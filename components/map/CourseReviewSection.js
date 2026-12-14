import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import RouteMap from '../RouteMap';
import RunningTypeIcon from '../RunningTypeIcon';
import courseReviewService from '../../services/courseReviewService';
import { useTheme } from '../../contexts/ThemeContext';
import { formatKm, formatDurationLabel } from '../../utils/runningStats';
import { getItemCoords } from '../../utils/mapSheetList';

const CARD_WIDTH = 200;
const THUMB_HEIGHT = 104;

/**
 * 러닝카페·푸드 상세의 "코스 후기" 영역.
 * 다른 러너가 올린 코스 카드(가로 스크롤)와 "내가 달린 코스 올리기" 버튼.
 * placeType: 'cafes' | 'foods'
 */
const CourseReviewSection = ({ place: placeDoc, placeType }) => {
  // 화면 사이로 넘길 값만 추린다 (가게 문서에는 Timestamp·GeoPoint가 섞여 있다)
  const place = useMemo(() => ({
    id: placeDoc.id,
    name: placeDoc.name || '',
    runningCertificationBenefit: placeDoc.runningCertificationBenefit || '',
    coordinates: getItemCoords(placeDoc),
  }), [placeDoc]);
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const navigation = useNavigation();
  const [reviews, setReviews] = useState([]);

  // 올리거나 지우고 돌아왔을 때도 바로 반영되게 화면에 돌아올 때마다 다시 읽는다
  useFocusEffect(useCallback(() => {
    let alive = true;
    courseReviewService.listByPlace(placeType, place.id)
      .then((list) => { if (alive) setReviews(list); })
      .catch((error) => console.warn('⚠️ 코스 후기 조회 실패:', error?.message || error));
    return () => { alive = false; };
  }, [placeType, place.id]));

  return (
    <View style={styles.section}>
      <View style={styles.titleRow}>
        <Ionicons name="map-outline" size={18} color={colors.TEXT} />
        <Text style={styles.title}>코스 후기</Text>
        {reviews.length > 0 && <Text style={styles.count}>{reviews.length}</Text>}
      </View>

      {reviews.length === 0 ? (
        <Text style={styles.empty}>아직 코스 후기가 없어요. 이 가게 근처를 달렸다면 첫 코스를 올려 보세요.</Text>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cards}>
          {reviews.map((review) => (
            <TouchableOpacity
              key={review.id}
              style={styles.card}
              activeOpacity={0.85}
              onPress={() => navigation.navigate('CourseReviewDetail', { review, place, placeType })}
              accessibilityRole="button"
              accessibilityLabel={`${review.authorName} 님의 코스 ${formatKm(review.distanceMeters)}킬로미터`}
            >
              <View style={styles.thumb}>
                <RouteMap provider="svg" coordinates={review.route} width={CARD_WIDTH} height={THUMB_HEIGHT} />
              </View>
              <View style={styles.cardBody}>
                <Text style={styles.stat}>
                  {formatKm(review.distanceMeters)}km
                  <Text style={styles.statSub}> · {formatDurationLabel(review.durationSeconds)}</Text>
                </Text>
                <View style={styles.authorRow}>
                  <Text style={styles.author} numberOfLines={1}>{review.authorName}</Text>
                  <RunningTypeIcon type={review.runningType} size={18} />
                </View>
                {!!review.text && <Text style={styles.text} numberOfLines={1}>{review.text}</Text>}
              </View>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      <TouchableOpacity
        style={styles.uploadButton}
        activeOpacity={0.85}
        onPress={() => navigation.navigate('CourseReviewUpload', { place, placeType })}
      >
        <Ionicons name="add" size={18} color={colors.TEXT} />
        <Text style={styles.uploadButtonText}>내가 달린 코스 올리기</Text>
      </TouchableOpacity>
    </View>
  );
};

const createStyles = (colors) => StyleSheet.create({
  section: {
    marginBottom: 20,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  title: {
    fontSize: 16,
    fontFamily: 'Pretendard-SemiBold',
    color: colors.TEXT,
  },
  count: {
    fontSize: 14,
    fontFamily: 'Pretendard-SemiBold',
    color: colors.PRIMARY,
  },
  empty: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.TEXT_SECONDARY,
  },
  cards: {
    gap: 10,
  },
  card: {
    width: CARD_WIDTH,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: colors.CARD,
    overflow: 'hidden',
  },
  thumb: {
    height: THUMB_HEIGHT,
    backgroundColor: colors.SURFACE,
  },
  cardBody: {
    padding: 12,
    gap: 4,
  },
  stat: {
    fontSize: 16,
    fontFamily: 'Pretendard-Bold',
    color: colors.TEXT,
  },
  statSub: {
    fontSize: 13,
    fontFamily: 'Pretendard-Medium',
    color: colors.TEXT_SECONDARY,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  author: {
    flexShrink: 1,
    fontSize: 13,
    fontFamily: 'Pretendard-Medium',
    color: colors.TEXT_SECONDARY_STRONG,
  },
  text: {
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
  },
  uploadButton: {
    marginTop: 12,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: colors.SURFACE,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  uploadButtonText: {
    fontSize: 15,
    fontFamily: 'Pretendard-SemiBold',
    color: colors.TEXT,
  },
});

export default CourseReviewSection;
