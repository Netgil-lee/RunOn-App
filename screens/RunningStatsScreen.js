import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../contexts/ThemeContext';
import runningStatsService from '../services/runningStatsService';
import RunningStatsChart from '../components/RunningStatsChart';
import {
  PERIOD_WEEK,
  PERIOD_MONTH,
  PERIOD_YEAR,
  buildPeriodStats,
  shiftAnchorDate,
  isCurrentPeriod,
  formatKm,
  formatPaceLabel,
  formatDurationLabel,
  getLatestActiveBucketIndex,
  getDistanceDelta,
  getHeatLevel,
  getCalendarLeadingBlanks,
  getTopBuckets,
  getElapsedMonths,
} from '../utils/runningStats';

// 스펙: design/running-stats-redesign/README.md
// 주 = 큰 요일 막대, 월 = 달력 + 일별 막대, 년 = 큰 숫자 + 월별 막대 + 많이 달린 달
const PERIOD_TABS = [
  { key: PERIOD_WEEK, label: '주', current: '이번 주' },
  { key: PERIOD_MONTH, label: '월', current: '이번 달' },
  { key: PERIOD_YEAR, label: '년', current: '올해' },
];
const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'];
const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];

// 좁은 칸에 넣는 짧은 시간 표기: "1:27"(1시간 27분), "36분"
const formatCompactDuration = (seconds) => {
  const safeSeconds = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}` : `${minutes}분`;
};

const RunningStatsScreen = ({ navigation }) => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  // 엣지 투 엣지 환경에서 마지막 내용이 하단 내비게이션 바에 가리지 않도록 여백을 더한다
  const insets = useSafeAreaInsets();

  const [period, setPeriod] = useState(PERIOD_WEEK);
  const [anchorDate, setAnchorDate] = useState(() => new Date());
  const [workouts, setWorkouts] = useState([]);
  const [selectedIndex, setSelectedIndex] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorCode, setErrorCode] = useState('');

  const loadWorkouts = useCallback(async (options = {}) => {
    const force = options?.force === true;
    if (force) setIsRefreshing(true);
    else setIsLoading(true);

    try {
      const result = await runningStatsService.loadAllWorkouts({ force });
      setWorkouts(result.workouts);
      setErrorCode(result.errorCode);
    } catch (error) {
      setWorkouts([]);
      setErrorCode(error?.code || 'UNKNOWN');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadWorkouts();
  }, [loadWorkouts]);

  const stats = useMemo(
    () => buildPeriodStats(workouts, { period, anchorDate }),
    [workouts, period, anchorDate],
  );
  // 직전 기간(지난주·지난달)과 거리 비교
  const previousStats = useMemo(
    () => buildPeriodStats(workouts, { period, anchorDate: shiftAnchorDate(period, anchorDate, -1) }),
    [workouts, period, anchorDate],
  );

  // 기간이 바뀌면 선택 상태를 초기화한다 (구간 수가 달라져 인덱스가 어긋난다)
  const handlePeriodChange = (nextPeriod) => {
    if (nextPeriod === period) return;
    setPeriod(nextPeriod);
    setAnchorDate(new Date());
    setSelectedIndex(null);
  };

  const handleShift = (step) => {
    setAnchorDate((prev) => shiftAnchorDate(period, prev, step));
    setSelectedIndex(null);
  };

  const isAtCurrentPeriod = isCurrentPeriod(period, anchorDate);
  const { summary, buckets } = stats;

  // 고른 구간이 없으면 기록이 있는 가장 최근 구간을 보여 준다
  const activeIndex = selectedIndex ?? getLatestActiveBucketIndex(buckets);
  const activeBucket = activeIndex !== null ? buckets[activeIndex] : null;
  // 같은 막대를 다시 눌러도 선택은 풀지 않는다 (상세 줄이 비지 않게)
  const handleSelectBucket = (index) => {
    if (index !== null) setSelectedIndex(index);
  };

  const delta = getDistanceDelta(summary.totalDistanceMeters, previousStats.summary.totalDistanceMeters);
  const previousLabel = period === PERIOD_WEEK
    ? '지난주'
    : `${previousStats.rangeStart.getMonth() + 1}월`;

  const renderDelta = () => {
    if (!delta || delta.direction === 'same') return null;
    const isUp = delta.direction === 'up';
    const tone = isUp ? colors.SUCCESS : colors.TEXT_SECONDARY;
    return (
      <View style={styles.delta}>
        <Ionicons name={isUp ? 'arrow-up' : 'arrow-down'} size={13} color={tone} />
        <Text style={[styles.deltaText, { color: tone }]}>
          {previousLabel}보다 {formatKm(delta.meters, 2)}km{isUp ? '' : ' 적음'}
        </Text>
      </View>
    );
  };

  // 총 거리 + 직전 기간 비교 (주·월 카드의 머리)
  const renderTotalHead = () => (
    <View style={styles.totalHead}>
      <Text style={styles.totalValue}>
        {formatKm(summary.totalDistanceMeters, 2)}
        <Text style={styles.totalUnit}> km</Text>
      </Text>
      {renderDelta()}
    </View>
  );

  // 요약 한 줄 4칸 (주·월)
  const renderStrip = () => {
    const cells = [
      { label: '러닝', value: `${summary.runCount}회` },
      { label: '평균 거리', value: `${formatKm(summary.avgDistanceMeters, 2)}km` },
      { label: '평균 페이스', value: formatPaceLabel(summary.avgPaceSecPerKm) },
      { label: '총 시간', value: formatCompactDuration(summary.totalDurationSeconds) },
    ];
    return (
      <View style={[styles.card, styles.strip]}>
        {cells.map((cell, index) => (
          <React.Fragment key={cell.label}>
            {index > 0 && <View style={styles.stripDivider} />}
            <View style={styles.stripCell}>
              <Text style={styles.stripValue} numberOfLines={1} adjustsFontSizeToFit>{cell.value}</Text>
              <Text style={styles.stripLabel}>{cell.label}</Text>
            </View>
          </React.Fragment>
        ))}
      </View>
    );
  };

  // 고른 날의 상세 (주·월)
  const renderDayDetail = () => {
    if (!activeBucket) return null;
    const { date, distanceMeters, durationSeconds, runCount } = activeBucket;
    const hasRun = runCount > 0;
    const pace = distanceMeters > 0 && durationSeconds > 0 ? durationSeconds / (distanceMeters / 1000) : 0;

    return (
      <View style={styles.card}>
        <Text style={styles.detailCaption}>선택한 날</Text>
        <Text style={styles.detailTitle}>
          {date.getMonth() + 1}월 {date.getDate()}일 ({DAY_NAMES[date.getDay()]})
          {hasRun ? ` · ${formatKm(distanceMeters, 2)}km` : ''}
        </Text>
        <Text style={styles.detailLine}>
          {hasRun
            ? [
                `페이스 ${formatPaceLabel(pace)}`,
                formatDurationLabel(durationSeconds),
                runCount > 1 ? `${runCount}회` : null,
              ].filter(Boolean).join(' · ')
            : '이 날은 러닝 기록이 없어요.'}
        </Text>
      </View>
    );
  };

  // 그래프 카드 제목 줄 오른쪽: 고른 구간의 거리
  const renderChartPick = () => {
    if (!activeBucket) return null;
    const label = period === PERIOD_YEAR
      ? activeBucket.label
      : `${activeBucket.date.getDate()}일 (${DAY_NAMES[activeBucket.date.getDay()]})`;
    return (
      <Text style={styles.cardNote}>
        {label} <Text style={styles.cardNoteStrong}>{formatKm(activeBucket.distanceMeters, 2)}km</Text>
      </Text>
    );
  };

  const renderWeek = () => (
    <>
      <View style={styles.card}>
        {renderTotalHead()}
        <RunningStatsChart
          stats={stats}
          selectedIndex={activeIndex}
          onSelectBucket={handleSelectBucket}
          showValues
          showSelection={false}
        />
      </View>
      {renderStrip()}
      {renderDayDetail()}
    </>
  );

  const renderMonth = () => {
    const blanks = getCalendarLeadingBlanks(stats.rangeStart);
    return (
      <>
        <View style={styles.card}>
          {renderTotalHead()}
          <View style={styles.calendar}>
            {WEEKDAYS.map((day) => (
              <View key={day} style={styles.calendarSlot}>
                <Text style={styles.calendarWeekday}>{day}</Text>
              </View>
            ))}
            {Array.from({ length: blanks }, (_, index) => (
              <View key={`blank-${index}`} style={styles.calendarSlot} />
            ))}
            {buckets.map((bucket, index) => {
              const level = getHeatLevel(bucket.distanceMeters, stats.maxDistanceMeters);
              const isSelected = activeIndex === index;
              return (
                <TouchableOpacity
                  key={bucket.key}
                  style={styles.calendarSlot}
                  activeOpacity={0.7}
                  onPress={() => handleSelectBucket(index)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`${bucket.label}일${bucket.runCount > 0 ? `, ${formatKm(bucket.distanceMeters, 2)}킬로미터` : ', 기록 없음'}`}
                >
                  <View
                    style={[
                      styles.calendarCell,
                      level === 1 && styles.calendarCellL1,
                      level === 2 && styles.calendarCellL2,
                      level === 3 && styles.calendarCellL3,
                      isSelected && styles.calendarCellSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.calendarDay,
                        level > 0 && styles.calendarDayActive,
                        level === 3 && styles.calendarDayL3,
                      ]}
                    >
                      {bucket.label}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={styles.legend}>
            <Text style={styles.legendText}>적게</Text>
            <View style={[styles.legendBox, styles.calendarCellL1]} />
            <View style={[styles.legendBox, styles.calendarCellL2]} />
            <View style={[styles.legendBox, styles.calendarCellL3]} />
            <Text style={styles.legendText}>많이</Text>
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>일별 거리</Text>
            {renderChartPick()}
          </View>
          <RunningStatsChart
            stats={stats}
            selectedIndex={activeIndex}
            onSelectBucket={handleSelectBucket}
            showSelection={false}
          />
        </View>
        {renderStrip()}
        {renderDayDetail()}
      </>
    );
  };

  const renderYear = () => {
    const months = getElapsedMonths(stats.rangeStart);
    const topMonths = getTopBuckets(buckets, 3);
    const tiles = [
      { label: '러닝', value: `${summary.runCount}회` },
      { label: '평균 페이스', value: formatPaceLabel(summary.avgPaceSecPerKm) },
      { label: '총 시간', value: formatDurationLabel(summary.totalDurationSeconds) },
      { label: '평균 거리', value: `${formatKm(summary.avgDistanceMeters, 2)}km` },
    ];

    return (
      <>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>총 거리</Text>
          <Text style={styles.heroValue}>
            {formatKm(summary.totalDistanceMeters, 2)}
            <Text style={styles.heroUnit}> km</Text>
          </Text>
          <Text style={styles.heroNote}>
            한 달 평균 {formatKm(summary.totalDistanceMeters / months, 2)}km
          </Text>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>월별 거리</Text>
            {renderChartPick()}
          </View>
          <RunningStatsChart
            stats={stats}
            selectedIndex={activeIndex}
            onSelectBucket={handleSelectBucket}
            showSelection={false}
          />
        </View>

        <View style={styles.tiles}>
          {tiles.map((tile) => (
            <View key={tile.label} style={styles.tile}>
              <Text style={styles.tileLabel}>{tile.label}</Text>
              <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>{tile.value}</Text>
            </View>
          ))}
        </View>

        {topMonths.length > 0 && (
          <View style={[styles.card, styles.listCard]}>
            <Text style={[styles.cardTitle, styles.listTitle]}>가장 많이 달린 달</Text>
            {topMonths.map((bucket) => (
              <View key={bucket.key} style={styles.listRow}>
                <View style={styles.listBody}>
                  <Text style={styles.listName}>{bucket.label}</Text>
                  <Text style={styles.listSub}>러닝 {bucket.runCount}회</Text>
                </View>
                <Text style={styles.listValue}>{formatKm(bucket.distanceMeters, 2)}km</Text>
              </View>
            ))}
          </View>
        )}
      </>
    );
  };

  const currentTab = PERIOD_TABS.find((tab) => tab.key === period);

  return (
    <View style={styles.container}>
      <SafeAreaView edges={['top']}>
        <View style={styles.headerContent}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backButton}
            accessibilityRole="button"
            accessibilityLabel="뒤로"
          >
            <Ionicons name="chevron-back" size={24} color={colors.TEXT} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>러닝 통계</Text>
          <View style={styles.headerSpacer} />
        </View>
      </SafeAreaView>

      <ScrollView
        style={styles.content}
        contentContainerStyle={[styles.contentContainer, { paddingBottom: 40 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
        refreshControl={(
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => loadWorkouts({ force: true })}
            tintColor={colors.PRIMARY}
            colors={[colors.PRIMARY]}
            progressBackgroundColor={colors.SURFACE}
          />
        )}
      >
        {/* 기간 단위 선택: 모임탭·커뮤니티탭의 상단 전환과 같은 모양 */}
        <View style={styles.periodTabs}>
          {PERIOD_TABS.map((tab) => {
            const selected = period === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.periodTab, selected && styles.periodTabActive]}
                activeOpacity={0.8}
                onPress={() => handlePeriodChange(tab.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
              >
                <Text style={[styles.periodTabText, selected && styles.periodTabTextActive]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* 기간 이동 */}
        <View style={styles.periodNav}>
          <TouchableOpacity
            style={styles.periodNavButton}
            onPress={() => handleShift(-1)}
            accessibilityRole="button"
            accessibilityLabel="이전 기간"
          >
            <Ionicons name="chevron-back" size={20} color={colors.TEXT} />
          </TouchableOpacity>
          <View style={styles.periodLabelBox}>
            <Text style={styles.periodLabel}>{stats.label}</Text>
            {isAtCurrentPeriod && <Text style={styles.periodSub}>{currentTab.current}</Text>}
          </View>
          <TouchableOpacity
            style={styles.periodNavButton}
            onPress={() => handleShift(1)}
            disabled={isAtCurrentPeriod}
            accessibilityRole="button"
            accessibilityLabel="다음 기간"
          >
            <Ionicons
              name="chevron-forward"
              size={20}
              color={isAtCurrentPeriod ? colors.BORDER : colors.TEXT}
            />
          </TouchableOpacity>
        </View>

        {isLoading ? (
          <View style={styles.placeholderCard}>
            <ActivityIndicator size="small" color={colors.PRIMARY} />
            <Text style={styles.placeholderTitle}>러닝 기록을 불러오는 중</Text>
          </View>
        ) : errorCode ? (
          <View style={styles.placeholderCard}>
            <Ionicons name="warning-outline" size={34} color={colors.WARNING} />
            <Text style={styles.placeholderTitle}>러닝 기록을 불러오지 못했어요</Text>
            <Text style={styles.placeholderText}>
              {errorCode === 'NO_PERMISSION'
                ? 'Health Connect에서 RunOn의 운동 기록 권한을 확인해주세요.'
                : '잠시 후 다시 시도해주세요.'}
            </Text>
            <TouchableOpacity
              style={styles.retryButton}
              onPress={() => loadWorkouts({ force: true })}
            >
              <Text style={styles.retryButtonText}>다시 시도</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {period === PERIOD_WEEK && renderWeek()}
            {period === PERIOD_MONTH && renderMonth()}
            {period === PERIOD_YEAR && renderYear()}

            {summary.runCount === 0 && (
              <Text style={styles.emptyHint}>이 기간에는 러닝 기록이 없어요.</Text>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
};

const createStyles = (colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.BACKGROUND,
  },
  headerContent: {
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
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  headerSpacer: {
    width: 44,
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 40,
    gap: 12,
  },

  // 기간 단위 선택 (ScheduleScreen의 modeToggle*, CommunityScreen의 tabs와 같은 모양)
  periodTabs: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 12,
    backgroundColor: colors.SURFACE,
  },
  periodTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    paddingVertical: 10,
  },
  periodTabActive: {
    backgroundColor: colors.PRIMARY,
  },
  periodTabText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.TEXT_SECONDARY,
  },
  periodTabTextActive: {
    color: '#000000',
  },
  periodNav: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  periodNavButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodLabelBox: {
    flex: 1,
    alignItems: 'center',
  },
  periodLabel: {
    fontSize: 16,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  periodSub: {
    marginTop: 2,
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },

  // 카드 공통
  card: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: colors.SURFACE,
    padding: 18,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  cardTitle: {
    fontSize: 15,
    color: colors.TEXT_SECONDARY_STRONG,
    fontFamily: 'Pretendard-SemiBold',
  },
  cardNote: {
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  cardNoteStrong: {
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },

  // 총 거리 + 직전 기간 비교
  totalHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    columnGap: 8,
    marginBottom: 8,
  },
  totalValue: {
    fontSize: 34,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  totalUnit: {
    fontSize: 17,
  },
  delta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  deltaText: {
    fontSize: 13,
    fontFamily: 'Pretendard-Bold',
  },

  // 요약 한 줄
  strip: {
    flexDirection: 'row',
    paddingVertical: 14,
    paddingHorizontal: 4,
  },
  stripCell: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  stripDivider: {
    width: 1,
    backgroundColor: colors.BORDER,
  },
  stripValue: {
    fontSize: 17,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  stripLabel: {
    marginTop: 2,
    fontSize: 12,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },

  // 고른 날 상세
  detailCaption: {
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  detailTitle: {
    marginTop: 2,
    fontSize: 17,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  detailLine: {
    marginTop: 4,
    fontSize: 13,
    color: colors.TEXT_SECONDARY_STRONG,
    fontFamily: 'Pretendard-Regular',
  },

  // 달력 (월)
  calendar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  calendarSlot: {
    width: `${100 / 7}%`,
    padding: 3,
    alignItems: 'center',
  },
  calendarWeekday: {
    fontSize: 12,
    lineHeight: 20,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  calendarCell: {
    alignSelf: 'stretch',
    height: 40,
    borderRadius: 10,
    backgroundColor: colors.CARD,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarCellL1: {
    backgroundColor: colors.PRIMARY + '38',
  },
  calendarCellL2: {
    backgroundColor: colors.PRIMARY + '80',
  },
  calendarCellL3: {
    backgroundColor: colors.PRIMARY,
  },
  calendarCellSelected: {
    borderWidth: 2,
    borderColor: colors.TEXT,
  },
  calendarDay: {
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  calendarDayActive: {
    color: colors.TEXT,
    fontFamily: 'Pretendard-SemiBold',
  },
  calendarDayL3: {
    color: '#000000',
    fontFamily: 'Pretendard-Bold',
  },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
    marginTop: 12,
  },
  legendBox: {
    width: 14,
    height: 14,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 12,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },

  // 년
  heroValue: {
    marginTop: 6,
    fontSize: 44,
    lineHeight: 50,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  heroUnit: {
    fontSize: 20,
  },
  heroNote: {
    marginTop: 8,
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: colors.SURFACE,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  tileLabel: {
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  tileValue: {
    marginTop: 4,
    fontSize: 22,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  listCard: {
    paddingBottom: 6,
  },
  listTitle: {
    paddingBottom: 12,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.BORDER,
  },
  listBody: {
    flex: 1,
  },
  listName: {
    fontSize: 15,
    color: colors.TEXT,
    fontFamily: 'Pretendard-SemiBold',
  },
  listSub: {
    marginTop: 2,
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  listValue: {
    fontSize: 16,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },

  // 불러오는 중·오류·빈 기간
  placeholderCard: {
    backgroundColor: colors.SURFACE,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.BORDER,
    paddingVertical: 40,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  placeholderTitle: {
    fontSize: 15,
    color: colors.TEXT,
    fontFamily: 'Pretendard-SemiBold',
    marginTop: 12,
  },
  placeholderText: {
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
  },
  retryButton: {
    marginTop: 16,
    paddingHorizontal: 20,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: colors.PRIMARY,
  },
  retryButtonText: {
    fontSize: 14,
    color: '#000000',
    fontFamily: 'Pretendard-SemiBold',
  },
  emptyHint: {
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
    textAlign: 'center',
    marginTop: 6,
  },
});

export default RunningStatsScreen;
