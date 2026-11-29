import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../contexts/ThemeContext';
import MannerMedal from './profile/MannerMedal';
import { MANNER_GOAL_KM, getMannerLevel } from '../utils/profileView';

// 매너거리 카드 내용: 등급 메달, 거리, 다음 단계까지 남은 거리
// 바깥 카드(테두리·여백)는 쓰는 쪽에서 그린다
const MannerDistanceDisplay = ({ currentDistance = 0, animated = false }) => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [displayDistance, setDisplayDistance] = useState(animated ? 0 : currentDistance);

  // 0km에서 현재 거리까지 숫자와 막대를 함께 올린다
  useEffect(() => {
    if (!animated) {
      setDisplayDistance(currentDistance);
      return undefined;
    }

    const startTime = Date.now();
    const duration = 1500;
    let frame;

    const tick = () => {
      const progress = Math.min((Date.now() - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayDistance(Math.round(currentDistance * eased * 10) / 10);
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      }
    };

    tick();
    return () => cancelAnimationFrame(frame);
  }, [currentDistance, animated]);

  // 단계와 남은 거리는 움직이는 숫자가 아니라 실제 거리 기준
  const level = getMannerLevel(currentDistance);
  const percent = Math.min(100, (displayDistance / MANNER_GOAL_KM) * 100);

  return (
    <View>
      <View style={styles.head}>
        <MannerMedal level={level.id} size={64} />
        <View style={styles.headText}>
          <Text style={styles.title}>매너거리 · {level.label}</Text>
          <Text style={styles.distance}>
            {displayDistance.toFixed(1)}
            <Text style={styles.distanceUnit}>km</Text>
          </Text>
        </View>
      </View>

      <View
        style={styles.bar}
        accessible
        accessibilityLabel={`${MANNER_GOAL_KM}km 중 ${Number(currentDistance).toFixed(1)}km`}
      >
        <View style={[styles.barFill, { width: `${percent}%` }]} />
      </View>

      {level.next && (
        <View style={styles.nextRow}>
          <MannerMedal level={level.next.id} size={24} />
          <Text style={styles.nextText}>
            다음 단계 {level.next.label}까지 {level.next.remaining.toFixed(1)}km
          </Text>
        </View>
      )}
    </View>
  );
};

const createStyles = (colors) => StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  headText: {
    flex: 1,
  },
  title: {
    fontSize: 14,
    color: colors.TEXT_SECONDARY_STRONG,
    fontFamily: 'Pretendard-SemiBold',
  },
  distance: {
    marginTop: 2,
    fontSize: 30,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  distanceUnit: {
    fontSize: 17,
  },
  bar: {
    height: 8,
    marginTop: 14,
    borderRadius: 4,
    backgroundColor: colors.BORDER,
    overflow: 'hidden',
  },
  barFill: {
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.PRIMARY,
  },
  nextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  nextText: {
    flex: 1,
    fontSize: 14,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
});

export default MannerDistanceDisplay;
