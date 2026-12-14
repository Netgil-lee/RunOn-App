import React, { useMemo, useRef } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';
import * as MediaLibrary from 'expo-media-library';
import RunningTypeIcon from '../components/RunningTypeIcon';
import { useTheme } from '../contexts/ThemeContext';
import { RUNNING_TYPES, getRunningType, MIN_RUNS } from '../utils/runningType';

/**
 * 러닝 성향 카드. 내 성향과 전체 8가지를 보여 준다.
 * params: { type, nickname } — type이 없으면 "아직 알아가는 중"
 */
const RunningTypeScreen = ({ navigation, route }) => {
  const { type: typeKey, nickname } = route.params || {};
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const cardRef = useRef(null);
  const type = getRunningType(typeKey);

  const handleShare = async () => {
    try {
      const permission = await MediaLibrary.requestPermissionsAsync(true);
      if (!permission.granted) {
        Alert.alert('사진 저장 권한이 필요해요', '설정에서 사진 접근을 허용해 주세요.');
        return;
      }
      const uri = await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile' });
      await MediaLibrary.saveToLibraryAsync(uri);
      Alert.alert('저장 완료', '러닝 성향 카드를 갤러리에 저장했어요.');
    } catch (error) {
      console.warn('⚠️ 성향 카드 저장 실패:', error?.message || error);
      Alert.alert('저장하지 못했어요', '잠시 후 다시 시도해 주세요.');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="뒤로">
          <Ionicons name="chevron-back" size={24} color={colors.TEXT} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>러닝 성향</Text>
        <View style={styles.backButton} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View ref={cardRef} collapsable={false} style={styles.card}>
          {type ? (
            <>
              <RunningTypeIcon type={typeKey} size={128} />
              {!!nickname && <Text style={styles.cardLabel}>{nickname} 님의 러닝 성향</Text>}
              <Text style={styles.cardName} accessibilityRole="header">{type.name}</Text>
              <Text style={styles.cardDescription}>{type.description}</Text>
            </>
          ) : (
            <>
              <Text style={styles.cardName} accessibilityRole="header">아직 알아가는 중</Text>
              <Text style={styles.cardDescription}>
                최근 8주 동안 {MIN_RUNS}번 이상 달리면{'\n'}내 러닝 성향을 알려 드려요.
              </Text>
            </>
          )}
        </View>

        <Text style={styles.sectionTitle}>전체 성향 8가지</Text>
        <View style={styles.grid}>
          {Object.entries(RUNNING_TYPES).map(([key, item]) => (
            <View key={key} style={styles.gridItem}>
              <RunningTypeIcon type={key} size={52} />
              <Text style={[styles.gridName, key === typeKey && styles.gridNameMine]}>{item.name}</Text>
            </View>
          ))}
        </View>
      </ScrollView>

      {type && (
        <View style={styles.footer}>
          <TouchableOpacity style={styles.shareButton} onPress={handleShare} activeOpacity={0.85}>
            <Text style={styles.shareButtonText}>카드 저장</Text>
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
};

const createStyles = (colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.BACKGROUND,
  },
  header: {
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
    fontFamily: 'Pretendard-Bold',
    color: colors.TEXT,
  },
  content: {
    padding: 20,
    gap: 16,
  },
  card: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 28,
    paddingHorizontal: 20,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: colors.CARD,
  },
  cardLabel: {
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
  },
  cardName: {
    fontSize: 26,
    fontFamily: 'Pretendard-Bold',
    color: colors.TEXT,
  },
  cardDescription: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    color: colors.TEXT_SECONDARY_STRONG,
  },
  sectionTitle: {
    marginTop: 4,
    fontSize: 15,
    fontFamily: 'Pretendard-Bold',
    color: colors.TEXT,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 14,
  },
  gridItem: {
    width: '25%',
    alignItems: 'center',
    gap: 6,
  },
  gridName: {
    fontSize: 12,
    textAlign: 'center',
    color: colors.TEXT_SECONDARY,
  },
  gridNameMine: {
    color: colors.TEXT,
    fontFamily: 'Pretendard-SemiBold',
  },
  footer: {
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  shareButton: {
    height: 56,
    borderRadius: 16,
    backgroundColor: colors.PRIMARY,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareButtonText: {
    fontSize: 17,
    fontFamily: 'Pretendard-Bold',
    color: colors.ON_PRIMARY,
  },
});

export default RunningTypeScreen;
