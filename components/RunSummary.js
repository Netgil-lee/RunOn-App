import React, { useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import RouteMap from './RouteMap';
import { useTheme } from '../contexts/ThemeContext';
import { splitDistance, paceDisplay } from '../utils/runDisplay';

const MAP_WIDTH = Dimensions.get('window').width - 40;
const MAP_HEIGHT = 200;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

const formatStartLine = (startDate) => {
  const date = new Date(startDate);
  if (Number.isNaN(date.getTime())) return '';
  // 기기·엔진마다 로케일 지원이 달라 직접 만든다 (Android 포함 같은 문구)
  const day = `${date.getMonth() + 1}월 ${date.getDate()}일 ${WEEKDAYS[date.getDay()]}요일`;
  const hours = date.getHours();
  const time = `${hours < 12 ? '오전' : '오후'} ${hours % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')}`;
  return `${day} · ${time} 시작`;
};

/**
 * 러닝 요약 (제목 · 큰 거리 · 시간/페이스/칼로리 · 경로)
 * 측정 화면의 종료 직후(저장 전)와 결과 화면(저장 후)이 같은 모양을 쓴다. children은 경로 아래에 붙는다.
 */
const RunSummary = ({
  title,
  saved = false,
  startDate,
  distanceMeters,
  durationText,
  paceText,
  calories,
  routeCoordinates,
  children,
}) => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const distance = splitDistance(distanceMeters);
  const hasRoute = Array.isArray(routeCoordinates) && routeCoordinates.length >= 2;

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          {saved && <Ionicons name="checkmark-circle" size={28} color={colors.PRIMARY} />}
          <Text style={styles.title} accessibilityRole="header">{title}</Text>
        </View>
        <Text style={styles.startLine}>{formatStartLine(startDate)}</Text>
      </View>

      <View style={styles.heroRow} accessible accessibilityLabel={`거리 ${distance.value}${distance.unit}`}>
        <Text style={styles.heroValue} numberOfLines={1} adjustsFontSizeToFit>{distance.value}</Text>
        <Text style={styles.heroUnit}>{distance.unit}</Text>
      </View>

      <View style={styles.statRow}>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>시간</Text>
          <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>{durationText || '00:00'}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>평균 페이스</Text>
          <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>{paceDisplay(paceText)}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>칼로리</Text>
          <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
            {Math.round(Number(calories) || 0)}<Text style={styles.statUnit}> kcal</Text>
          </Text>
        </View>
      </View>

      <View style={styles.mapWrap}>
        {hasRoute ? (
          <RouteMap coordinates={routeCoordinates} width={MAP_WIDTH} height={MAP_HEIGHT} />
        ) : (
          <Text style={styles.mapPlaceholder}>이동 경로 데이터가 없습니다.</Text>
        )}
      </View>

      {children}
    </ScrollView>
  );
};

const createStyles = (colors) => StyleSheet.create({
  scroll: {
    flex: 1,
  },
  content: {
    gap: 16,
    paddingBottom: 16,
  },
  header: {
    gap: 6,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    color: colors.TEXT,
    fontSize: 26,
    fontWeight: '800',
  },
  startLine: {
    color: colors.TEXT_SECONDARY,
    fontSize: 14,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  heroValue: {
    color: colors.TEXT,
    fontSize: 88,
    lineHeight: 92,
    fontWeight: '800',
    letterSpacing: -2.5,
    includeFontPadding: false, // Android: 큰 글자 위아래 여백 때문에 잘리지 않게
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  heroUnit: {
    color: colors.TEXT_SECONDARY,
    fontSize: 22,
    fontWeight: '700',
  },
  statRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statCard: {
    flex: 1,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: colors.CARD,
    gap: 6,
  },
  statLabel: {
    color: colors.TEXT_SECONDARY,
    fontSize: 12,
  },
  statValue: {
    color: colors.TEXT,
    fontSize: 20,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  statUnit: {
    color: colors.TEXT_SECONDARY,
    fontSize: 13,
    fontWeight: '500',
  },
  mapWrap: {
    height: MAP_HEIGHT,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: colors.CARD,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  mapPlaceholder: {
    color: colors.TEXT_SECONDARY,
    fontSize: 12,
  },
});

export default RunSummary;
