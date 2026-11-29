import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../contexts/ThemeContext';
import { buildPreferenceRows, parseTagCounts } from '../../utils/profileView';

// 프로필 탭과 참여자 프로필이 함께 쓰는 카드들 (스펙: design/profile-redesign/README.md)

const useStyles = () => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
};

// 러닝 취향: 페이스·코스·시간·스타일·계절·목표를 카드 한 장에.
// compareWith(내 러닝 취향)를 주면 같은 항목만, highlightAll이면(내 프로필) 모든 항목을 색으로 표시한다
export const PreferenceCard = ({ runningProfile, compareWith = null, onEdit, highlightAll = false }) => {
  const { styles } = useStyles();
  const { rows, sameCount } = buildPreferenceRows(runningProfile, compareWith);

  return (
    <View style={[styles.card, styles.preferenceCard]}>
      <View style={[styles.cardHead, styles.preferenceHead]}>
        <Text style={styles.cardTitle}>러닝 취향</Text>
        {onEdit ? (
          <TouchableOpacity onPress={onEdit} hitSlop={12} accessibilityRole="button">
            <Text style={styles.linkText}>편집</Text>
          </TouchableOpacity>
        ) : compareWith ? (
          <View style={styles.legend}>
            <View style={styles.legendDot} />
            <Text style={styles.caption}>나와 같은 항목 {sameCount}개</Text>
          </View>
        ) : null}
      </View>
      {rows.map((row) => (
        <View key={row.label} style={styles.preferenceRow}>
          <Text style={styles.preferenceLabel}>{row.label}</Text>
          <View style={styles.tagWrap}>
            {row.items.length > 0 ? (
              row.items.map((item) => (
                <View key={item.text} style={[styles.tag, (highlightAll || item.same) && styles.tagSame]}>
                  <Text style={[styles.tagText, (highlightAll || item.same) && styles.tagTextSame]}>{item.text}</Text>
                </View>
              ))
            ) : (
              <Text style={styles.emptyInline}>아직 입력하지 않았어요</Text>
            )}
          </View>
        </View>
      ))}
    </View>
  );
};

// 총 참여 / 이번 달 / 주최 모임 (+ showManner면 러닝 매너)
export const ActivityStatsRow = ({ stats, showManner = false }) => {
  const { colors, styles } = useStyles();
  const cells = [
    { label: '총 참여', value: stats.totalParticipated },
    { label: '이번 달', value: stats.thisMonth },
    { label: '주최 모임', value: stats.hostedEvents },
  ];

  return (
    <View style={[styles.card, styles.statsCard]}>
      {showManner && (
        <View style={styles.statCell}>
          <View style={styles.statValueRow}>
            <Ionicons name="heart" size={18} color={colors.PINK} />
            <Text style={styles.statValue}>{stats.mannerScore}</Text>
          </View>
          <Text style={styles.caption}>러닝 매너</Text>
        </View>
      )}
      {cells.map((cell, index) => (
        <React.Fragment key={cell.label}>
          {(showManner || index > 0) && <View style={styles.statDivider} />}
          <View style={styles.statCell}>
            <Text style={styles.statValue}>{cell.value}</Text>
            <Text style={styles.caption}>{cell.label}</Text>
          </View>
        </React.Fragment>
      ))}
    </View>
  );
};

// 러닝 매너 점수 (5점 만점)
export const MannerScoreCard = ({ score, count }) => {
  const { colors, styles } = useStyles();
  const safeScore = Math.max(0, Math.min(5, Number(score) || 0));

  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <Text style={styles.cardTitle}>러닝 매너</Text>
        <Text style={styles.caption}>{count > 0 ? `평가 ${count}개` : '아직 받은 평가가 없어요'}</Text>
      </View>
      <View style={styles.scoreRow}>
        <Ionicons name="heart" size={26} color={colors.PINK} />
        <Text style={styles.scoreValue}>{safeScore}</Text>
        <Text style={styles.scoreMax}>/ 5.0</Text>
      </View>
      <View
        style={styles.bar}
        accessible
        accessibilityLabel={`5점 만점에 ${safeScore}점`}
      >
        <View style={[styles.barFill, { width: `${(safeScore / 5) * 100}%`, backgroundColor: colors.PINK }]} />
      </View>
      <Text style={[styles.caption, styles.scoreNote]}>
        모임이 끝난 뒤 함께 달린 러너들이 남긴 평가의 평균이에요.
      </Text>
    </View>
  );
};

// 받은 태그: 문구 + 막대 + 횟수, 많이 받은 순서
export const TagBarsCard = ({ title, tags, note, emptyText, tone = 'primary' }) => {
  const { colors, styles } = useStyles();
  const items = parseTagCounts(tags);
  const max = items.length > 0 ? items[0].count : 1;
  const barColor = tone === 'warning' ? colors.WARNING : colors.PRIMARY;

  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <Text style={styles.cardTitle}>{title}</Text>
        {note ? <Text style={styles.caption}>{note}</Text> : null}
      </View>
      {items.length > 0 ? (
        items.map((item) => (
          <View key={item.label} style={styles.tagBarRow}>
            <Text style={styles.tagBarLabel} numberOfLines={1}>{item.label}</Text>
            <View style={[styles.bar, styles.tagBar]}>
              <View style={[styles.barFill, { width: `${(item.count / max) * 100}%`, backgroundColor: barColor }]} />
            </View>
            <Text style={styles.tagBarCount}>{item.count}</Text>
          </View>
        ))
      ) : (
        <Text style={[styles.emptyInline, styles.tagBarEmpty]}>{emptyText}</Text>
      )}
    </View>
  );
};

const createStyles = (colors) => StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: colors.BORDER,
    borderRadius: 16,
    backgroundColor: colors.SURFACE,
    padding: 18,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitle: {
    fontSize: 15,
    color: colors.TEXT_SECONDARY_STRONG,
    fontFamily: 'Pretendard-SemiBold',
  },
  caption: {
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  linkText: {
    fontSize: 14,
    color: colors.TEXT,
    fontFamily: 'Pretendard-SemiBold',
    textDecorationLine: 'underline',
  },
  emptyInline: {
    fontSize: 14,
    lineHeight: 32,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },

  // 러닝 취향
  preferenceCard: {
    paddingBottom: 6,
  },
  preferenceHead: {
    paddingBottom: 12,
  },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.PRIMARY,
    backgroundColor: colors.PRIMARY + '22',
  },
  preferenceRow: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.BORDER,
  },
  preferenceLabel: {
    width: 52,
    fontSize: 14,
    lineHeight: 32,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  tagWrap: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  tag: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.BORDER,
    justifyContent: 'center',
  },
  tagSame: {
    borderColor: colors.PRIMARY,
    backgroundColor: colors.PRIMARY + '22',
  },
  tagText: {
    fontSize: 14,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Regular',
  },
  tagTextSame: {
    fontFamily: 'Pretendard-Bold',
  },

  // 활동 숫자
  statsCard: {
    flexDirection: 'row',
    paddingVertical: 16,
    paddingHorizontal: 4,
  },
  statCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  statValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statValue: {
    fontSize: 22,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  statDivider: {
    width: 1,
    backgroundColor: colors.BORDER,
  },

  // 러닝 매너
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  scoreValue: {
    fontSize: 34,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  scoreMax: {
    fontSize: 18,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-SemiBold',
  },
  scoreNote: {
    marginTop: 10,
    lineHeight: 18,
  },
  bar: {
    height: 8,
    marginTop: 12,
    borderRadius: 4,
    backgroundColor: colors.BORDER,
    overflow: 'hidden',
  },
  barFill: {
    height: 8,
    borderRadius: 4,
  },

  // 받은 태그
  tagBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
  },
  tagBarLabel: {
    width: 150,
    fontSize: 14,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Regular',
  },
  tagBar: {
    flex: 1,
    marginTop: 0,
  },
  tagBarCount: {
    width: 22,
    textAlign: 'right',
    fontSize: 14,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  tagBarEmpty: {
    marginTop: 6,
  },
});
