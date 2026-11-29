import React, { useMemo } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../../contexts/ThemeContext';
import { parseEventStart } from '../../utils/eventDateTime';
import {
  hasEventPhoto, getParticipantCount, formatRunDistance, formatEventCardWhen,
} from '../../utils/mapSheetList';

const TINT_ALPHA = '29'; // 약 16%
const ALMOST_FULL_SEATS = 2; // 남은 자리가 이 이하면 '마감 임박'

// 사진이 없는 모임은 시작 시간대에 맞는 아이콘을 쓴다 (홈 '내 주변 모임'과 같은 규칙)
const getTimeIcon = (start) => {
  if (!start) return 'run';
  const hour = start.getHours();
  if (hour >= 19 || hour < 5) return 'weather-night';
  if (hour < 10) return 'weather-sunset-up';
  return 'run';
};

/**
 * 지도 바텀시트의 모임 카드.
 * 위에 모임 사진(일시·유형을 사진 위에), 아래에 제목·장소·거리/페이스/인원, 정원이 있으면 인원 막대.
 */
const EventCard = ({ event, onPress }) => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const start = parseEventStart(event);
  const typeLabel = String(event.type || event.eventType || '').trim() || '러닝모임';
  const joined = getParticipantCount(event);
  const capacity = Number(event.maxParticipants) || 0;
  const seatsLeft = capacity ? Math.max(0, capacity - joined) : null;

  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.85}>
      <View style={[styles.photo, { backgroundColor: `${colors.SHORTCUT_BLUE}${TINT_ALPHA}` }]}>
        {hasEventPhoto(event) ? (
          <Image source={{ uri: event.imageUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <MaterialCommunityIcons name={getTimeIcon(start)} size={34} color={colors.SHORTCUT_BLUE} />
        )}
        <View style={styles.whenChip}>
          <Text style={styles.whenText} numberOfLines={1} allowFontScaling={false}>
            {formatEventCardWhen(event)}
          </Text>
        </View>
        <View style={styles.typeChip}>
          <Text style={styles.typeText} numberOfLines={1} allowFontScaling={false}>{typeLabel}</Text>
        </View>
      </View>

      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={2}>{event.title || '제목 없음'}</Text>
        {!!event.location && <Text style={styles.place} numberOfLines={1}>{event.location}</Text>}

        <View style={styles.stats}>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>거리</Text>
            <Text style={styles.statValue} numberOfLines={1}>{formatRunDistance(event)}</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>페이스</Text>
            <Text style={styles.statValue} numberOfLines={1}>{event.pace || '-'}</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>인원</Text>
            <Text style={styles.statValue} numberOfLines={1}>
              {capacity ? `${joined}/${capacity}` : `${joined}명`}
            </Text>
          </View>
        </View>

        {seatsLeft != null && (
          <>
            <View style={styles.barTrack}>
              <View style={[styles.barFill, { width: `${Math.min(100, (joined / capacity) * 100)}%` }]} />
            </View>
            <View style={styles.barLabels}>
              <Text style={styles.barText}>{seatsLeft > 0 ? `${seatsLeft}자리 남음` : '정원 마감'}</Text>
              {seatsLeft > 0 && seatsLeft <= ALMOST_FULL_SEATS && (
                <Text style={styles.almostFull}>마감 임박</Text>
              )}
            </View>
          </>
        )}
      </View>
    </TouchableOpacity>
  );
};

const createStyles = (colors) => StyleSheet.create({
  card: {
    marginHorizontal: 16,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: colors.CARD,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.BORDER,
  },
  photo: {
    height: 104,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // 사진 위에 올리는 칩이라 테마와 무관하게 어두운 바탕 + 흰 글자
  whenChip: {
    position: 'absolute',
    top: 10,
    left: 10,
    maxWidth: '62%',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: 'rgba(15, 17, 21, 0.78)',
  },
  whenText: {
    fontSize: 12,
    fontFamily: 'Pretendard-SemiBold',
    color: '#FFFFFF',
  },
  typeChip: {
    position: 'absolute',
    top: 10,
    right: 10,
    maxWidth: '32%',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: colors.PRIMARY,
  },
  typeText: {
    fontSize: 11,
    fontFamily: 'Pretendard-Bold',
    color: colors.ON_PRIMARY,
  },
  body: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 12,
  },
  title: {
    fontSize: 16,
    lineHeight: 21,
    fontFamily: 'Pretendard-SemiBold',
    color: colors.TEXT,
  },
  place: {
    marginTop: 3,
    fontSize: 13,
    fontFamily: 'Pretendard-Regular',
    color: colors.TEXT_SECONDARY,
  },
  stats: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 10,
  },
  stat: {
    flex: 1,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: colors.SURFACE,
  },
  statLabel: {
    fontSize: 11,
    fontFamily: 'Pretendard-Regular',
    color: colors.TEXT_SECONDARY,
  },
  statValue: {
    marginTop: 1,
    fontSize: 14,
    fontFamily: 'Pretendard-SemiBold',
    color: colors.TEXT,
  },
  barTrack: {
    height: 4,
    marginTop: 10,
    borderRadius: 2,
    overflow: 'hidden',
    backgroundColor: colors.SURFACE,
  },
  barFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: colors.PRIMARY,
  },
  barLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 5,
  },
  barText: {
    fontSize: 12,
    fontFamily: 'Pretendard-Regular',
    color: colors.TEXT_SECONDARY,
  },
  almostFull: {
    fontSize: 12,
    fontFamily: 'Pretendard-SemiBold',
    color: colors.MEETING_ACCENT,
  },
});

export default React.memo(EventCard);
