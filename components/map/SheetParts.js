import React, { useMemo } from 'react';
import { View, Text, TextInput, Image, TouchableOpacity, StyleSheet } from 'react-native';
import Reanimated, { useAnimatedStyle, interpolate, Extrapolation } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import EmptyStateIcon from '../EmptyStateIcon';
import { useTheme } from '../../contexts/ThemeContext';

// 제목 줄 아래 한 칸의 높이. 접힌 상태에서는 미리보기, 펼치면 검색창이 같은 자리를 쓴다
export const SHEET_SLOT_HEIGHT = 52;
// 접힌 상태에서 탭바 위로 보이는 시트 높이 (손잡이 28 + 제목 줄 32 + 한 칸 52 + 아래 여백 12)
export const SHEET_COLLAPSED_VISIBLE_HEIGHT = 124;

const SIDE = 16;
const TINT_ALPHA = '29'; // 약 16%

/** 목록 제목 줄: '러닝모임 12개' + 오른쪽 보조 문구. count 가 null 이면 불러오는 중 */
export const SheetHeader = ({ label, count, unit, meta }) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  // 밝은 테마에서는 시안 글자가 잘 안 보여 본문 색을 쓴다
  const countColor = count === 0 ? colors.TEXT_SECONDARY : (isDark ? colors.PRIMARY : colors.TEXT);

  return (
    <View style={styles.header}>
      <Text style={styles.headerTitle} numberOfLines={1}>
        {label}
        {count != null && (
          <>
            {' '}
            <Text style={{ color: countColor }}>{count}</Text>
            {unit}
          </>
        )}
      </Text>
      {!!meta && <Text style={styles.headerMeta} numberOfLines={1}>{meta}</Text>}
    </View>
  );
};

/** 목록 검색창 */
export const SheetSearchBar = ({ value, onChangeText, placeholder, editable = true }) => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={styles.searchBar}>
      <Ionicons name="search" size={18} color={colors.TEXT_SECONDARY} />
      <TextInput
        style={styles.searchInput}
        placeholder={placeholder}
        placeholderTextColor={colors.TEXT_SECONDARY}
        value={value}
        onChangeText={onChangeText}
        editable={editable}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
      />
      {value.length > 0 && (
        <TouchableOpacity
          onPress={() => onChangeText('')}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityLabel="검색어 지우기"
        >
          <Ionicons name="close-circle" size={18} color={colors.TEXT_SECONDARY} />
        </TouchableOpacity>
      )}
    </View>
  );
};

/** 접힌 상태 미리보기: 가장 가까운(첫) 항목 한 줄. 누르면 상세로 간다 */
export const CollapsedPreview = ({ imageUri, icon, tint, title, subtitle, onPress }) => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <TouchableOpacity style={styles.preview} onPress={onPress} activeOpacity={0.8} accessibilityRole="button">
      <View style={[styles.previewThumb, { backgroundColor: `${tint}${TINT_ALPHA}` }]}>
        {imageUri ? (
          <Image source={{ uri: imageUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <Ionicons name={icon} size={18} color={tint} />
        )}
      </View>
      <View style={styles.previewTexts}>
        <Text style={styles.previewTitle} numberOfLines={1}>{title}</Text>
        {!!subtitle && <Text style={styles.previewSubtitle} numberOfLines={1}>{subtitle}</Text>}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.TEXT_SECONDARY} />
    </TouchableOpacity>
  );
};

/** 접힌 상태에서 목록이 비었을 때의 한 줄 안내 */
export const CollapsedEmpty = ({ message, actionLabel, onActionPress }) => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={[styles.preview, styles.previewEmpty]}>
      <Text style={styles.previewEmptyText} numberOfLines={1}>{message}</Text>
      {!!actionLabel && (
        <TouchableOpacity style={styles.smallAction} onPress={onActionPress} accessibilityRole="button">
          <Text style={styles.smallActionText} numberOfLines={1}>{actionLabel}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

/**
 * 제목 줄 아래 한 칸. 시트가 접혀 있으면 미리보기를, 펼치면 검색창을 보여준다.
 * 높이는 그대로 두고 투명도만 시트 위치(animatedIndex)에 맞춰 바꾼다.
 * collapsed 는 터치를 어느 쪽이 받을지 정한다.
 */
export const SheetTopSlot = ({ animatedIndex, collapsed, preview, search }) => {
  const previewStyle = useAnimatedStyle(() => ({
    opacity: interpolate(animatedIndex.value, [0, 0.5], [1, 0], Extrapolation.CLAMP),
  }));
  const searchStyle = useAnimatedStyle(() => ({
    opacity: interpolate(animatedIndex.value, [0.3, 0.8], [0, 1], Extrapolation.CLAMP),
  }));

  return (
    <View style={slotStyles.slot}>
      <Reanimated.View style={[StyleSheet.absoluteFill, slotStyles.layer, searchStyle]} pointerEvents={collapsed ? 'none' : 'auto'}>
        {search}
      </Reanimated.View>
      <Reanimated.View style={[StyleSheet.absoluteFill, slotStyles.layer, previewStyle]} pointerEvents={collapsed ? 'auto' : 'none'}>
        {preview}
      </Reanimated.View>
    </View>
  );
};

/** 펼친 상태에서 목록이 비었을 때: 왜 비었는지와 다음에 할 일 */
// art(EmptyStateIcon 이름)를 주면 동그란 바탕의 선 그림 대신 컬러 아이콘을 그린다
export const SheetEmptyState = ({ icon, art, tint, title, description, actionLabel, onActionPress }) => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const accent = tint || colors.PRIMARY;

  return (
    <View style={styles.empty}>
      {art ? (
        <View style={styles.emptyArt}>
          <EmptyStateIcon name={art} />
        </View>
      ) : (
        <View style={[styles.emptyIcon, { backgroundColor: `${accent}${TINT_ALPHA}` }]}>
          <Ionicons name={icon} size={28} color={accent} />
        </View>
      )}
      <Text style={styles.emptyTitle}>{title}</Text>
      {!!description && <Text style={styles.emptyDescription}>{description}</Text>}
      {!!actionLabel && (
        <TouchableOpacity style={styles.emptyAction} onPress={onActionPress} accessibilityRole="button">
          <Text style={styles.emptyActionText}>{actionLabel}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const slotStyles = StyleSheet.create({
  slot: {
    height: SHEET_SLOT_HEIGHT,
    marginHorizontal: SIDE,
  },
  layer: {
    justifyContent: 'center',
  },
});

const createStyles = (colors) => StyleSheet.create({
  header: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: SIDE,
  },
  headerTitle: {
    flexShrink: 1,
    fontSize: 17,
    lineHeight: 22,
    fontFamily: 'Pretendard-SemiBold',
    color: colors.TEXT,
  },
  headerMeta: {
    fontSize: 13,
    lineHeight: 22,
    fontFamily: 'Pretendard-Regular',
    color: colors.TEXT_SECONDARY,
  },
  searchBar: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: 22,
    backgroundColor: colors.CARD,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.BORDER,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontFamily: 'Pretendard-Regular',
    color: colors.TEXT,
  },
  preview: {
    height: SHEET_SLOT_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 9,
    borderRadius: 14,
    backgroundColor: colors.CARD,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.BORDER,
  },
  previewThumb: {
    width: 36,
    height: 36,
    borderRadius: 9,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewTexts: {
    flex: 1,
  },
  previewTitle: {
    fontSize: 14,
    fontFamily: 'Pretendard-SemiBold',
    color: colors.TEXT,
  },
  previewSubtitle: {
    marginTop: 2,
    fontSize: 12,
    fontFamily: 'Pretendard-Regular',
    color: colors.TEXT_SECONDARY,
  },
  previewEmpty: {
    paddingLeft: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  previewEmptyText: {
    flex: 1,
    fontSize: 14,
    fontFamily: 'Pretendard-Medium',
    color: colors.TEXT_SECONDARY_STRONG,
  },
  smallAction: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: colors.PRIMARY,
  },
  smallActionText: {
    fontSize: 12,
    fontFamily: 'Pretendard-SemiBold',
    color: colors.ON_PRIMARY,
  },
  empty: {
    alignItems: 'center',
    paddingHorizontal: 28,
    paddingTop: 28,
    paddingBottom: 12,
  },
  emptyArt: {
    marginBottom: 12,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontSize: 16,
    fontFamily: 'Pretendard-SemiBold',
    color: colors.TEXT,
    textAlign: 'center',
  },
  emptyDescription: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: 'Pretendard-Regular',
    color: colors.TEXT_SECONDARY,
    textAlign: 'center',
  },
  emptyAction: {
    alignSelf: 'stretch',
    alignItems: 'center',
    marginTop: 18,
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: colors.PRIMARY,
  },
  emptyActionText: {
    fontSize: 15,
    fontFamily: 'Pretendard-SemiBold',
    color: colors.ON_PRIMARY,
  },
});
