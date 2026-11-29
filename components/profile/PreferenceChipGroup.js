import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../contexts/ThemeContext';

// 프로필 수정의 선택 칩 묶음. 온보딩(OnboardingScreen)의 칩과 같은 모양이다.
// columns를 주면 한 줄에 그 수만큼 같은 폭으로 놓는다(시간·계절·레벨)
const PreferenceChipGroup = ({
  title,
  subtitle,
  options,
  selected,
  onToggle,
  getLabel = (option) => option.title,
  getSub,
  columns,
}) => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      <View style={styles.wrap}>
        {options.map((option) => {
          const isOn = selected.includes(option.id);
          const sub = getSub ? getSub(option) : null;
          return (
            <TouchableOpacity
              key={option.id}
              style={[
                styles.chip,
                columns && styles.chipColumn,
                sub && styles.chipTall,
                isOn && styles.chipOn,
              ]}
              onPress={() => onToggle(option.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: isOn }}
            >
              <View style={styles.chipLine}>
                {isOn && !columns && <Ionicons name="checkmark" size={16} color={colors.TEXT} />}
                <Text style={[styles.chipText, isOn && styles.chipTextOn]}>{getLabel(option)}</Text>
              </View>
              {sub ? <Text style={styles.chipSub}>{sub}</Text> : null}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const createStyles = (colors) => StyleSheet.create({
  title: {
    fontSize: 15,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-SemiBold',
    marginBottom: 8,
  },
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    height: 44,
    paddingHorizontal: 15,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: colors.SURFACE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipColumn: {
    flex: 1,
    paddingHorizontal: 0,
  },
  chipTall: {
    height: 64,
    borderRadius: 14,
    gap: 3,
  },
  chipOn: {
    borderColor: colors.PRIMARY,
    backgroundColor: colors.PRIMARY + '22',
  },
  chipLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  chipText: {
    fontSize: 15,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Regular',
  },
  chipTextOn: {
    fontFamily: 'Pretendard-Bold',
  },
  chipSub: {
    fontSize: 12,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
});

export default PreferenceChipGroup;
