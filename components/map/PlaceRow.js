import React, { useMemo } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../../contexts/ThemeContext';
import { getOpenStatus } from '../../utils/openStatus';
import { getPlaceImage, isNewPlace, hasBenefit } from '../../utils/mapSheetList';

const TINT_ALPHA = '29'; // 약 16%
const IMAGE_SIZE = 92;

/**
 * 지도 바텀시트의 러닝카페·푸드 한 줄.
 * 왼쪽 사진, 오른쪽에 이름, 한 줄 설명(없으면 주소), 러닝인증 혜택, 영업 상태.
 * type: 'cafe' | 'food'.
 */
const PlaceRow = ({ place, type, isLast, onPress }) => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const isCafe = type === 'cafe';
  const accent = isCafe ? colors.SHORTCUT_AMBER : colors.SHORTCUT_GREEN;
  const imageUri = getPlaceImage(place);
  const status = getOpenStatus(place.operatingHours);
  const summary = place.description || place.address || '';

  return (
    <TouchableOpacity
      style={[styles.row, !isLast && styles.divider]}
      onPress={onPress}
      activeOpacity={0.85}
    >
      <View style={[styles.imageBox, { backgroundColor: `${accent}${TINT_ALPHA}` }]}>
        {imageUri ? (
          <Image source={{ uri: imageUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <MaterialCommunityIcons name={isCafe ? 'coffee' : 'food-apple'} size={32} color={accent} />
        )}
        {isNewPlace(place) && (
          <View style={styles.newBadge}>
            <Text style={styles.newBadgeText} allowFontScaling={false}>NEW</Text>
          </View>
        )}
      </View>

      <View style={styles.main}>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>{place.name || (isCafe ? '카페' : '러닝푸드')}</Text>
        </View>

        {!!summary && <Text style={styles.summary} numberOfLines={1}>{summary}</Text>}

        {hasBenefit(place) && (
          <View style={styles.benefit}>
            <Text style={styles.benefitText} numberOfLines={2}>{place.runningCertificationBenefit.trim()}</Text>
          </View>
        )}

        {!!status && (
          <View style={styles.footer}>
              <View style={styles.status}>
                <View style={[styles.statusDot, { backgroundColor: status.isOpen ? colors.SUCCESS : colors.TEXT_SECONDARY }]} />
                <Text style={styles.footerText} numberOfLines={1}>
                  <Text style={status.isOpen ? styles.statusOpen : styles.statusClosed}>{status.statusText}</Text>
                  {status.detail ? ` · ${status.detail}` : ''}
                </Text>
              </View>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
};

const createStyles = (colors) => StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 12,
    marginHorizontal: 16,
    paddingVertical: 12,
  },
  divider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.BORDER,
  },
  imageBox: {
    width: IMAGE_SIZE,
    height: IMAGE_SIZE,
    borderRadius: 14,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  newBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: colors.PRIMARY,
  },
  newBadgeText: {
    fontSize: 10,
    fontFamily: 'Pretendard-Bold',
    color: colors.ON_PRIMARY,
  },
  main: {
    flex: 1,
    minHeight: IMAGE_SIZE,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  name: {
    flexShrink: 1,
    fontSize: 16,
    fontFamily: 'Pretendard-SemiBold',
    color: colors.TEXT,
  },
  summary: {
    marginTop: 3,
    fontSize: 13,
    fontFamily: 'Pretendard-Regular',
    color: colors.TEXT_SECONDARY,
  },
  benefit: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    marginTop: 7,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: `${colors.PRIMARY}1F`,
  },
  // 밝은 테마에서 시안 글자는 잘 안 보여 본문 계열 색을 쓰고, 시안은 바탕에만 쓴다
  benefitText: {
    flexShrink: 1,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: 'Pretendard-Medium',
    color: colors.TEXT_SECONDARY_STRONG,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 'auto',
    paddingTop: 7,
  },
  // 영업 상태는 글자에 색을 입히지 않고 앞의 작은 점으로만 구분한다 (영업 중 = 초록 점, 그 외 = 회색 점)
  status: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusOpen: {
    fontFamily: 'Pretendard-SemiBold',
    color: colors.TEXT_SECONDARY_STRONG,
  },
  statusClosed: {
    fontFamily: 'Pretendard-Medium',
    color: colors.TEXT_SECONDARY,
  },
  footerText: {
    flexShrink: 1,
    fontSize: 12,
    fontFamily: 'Pretendard-Regular',
    color: colors.TEXT_SECONDARY,
  },
});

export default React.memo(PlaceRow);
