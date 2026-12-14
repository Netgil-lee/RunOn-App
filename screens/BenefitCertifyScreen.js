import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import firestoreService from '../services/firestoreService';
import benefitService from '../services/benefitService';
import runningStatsService from '../services/runningStatsService';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { getItemCoords } from '../utils/mapSheetList';
import { getDistanceMeters } from '../utils/eventRegion';
import { parseBenefitMinKm } from '../utils/courseGeo';
import { getCertifyStatus, getRecordKey, NEAR_SHOP_RADIUS_M } from '../utils/benefitCertify';
import { getWorkoutDistanceMeters } from '../utils/runningWorkouts';
import { formatKm } from '../utils/runningStats';

const formatTime = (value) => {
  const date = new Date(value);
  const hours = date.getHours();
  return `${hours < 12 ? '오전' : '오후'} ${hours % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')}`;
};

/**
 * 러닝 혜택 인증. 가게에 붙은 QR(runon://benefit/{cafes|foods}/{id})을 찍으면 열린다.
 * 오늘 달린 기록을 골라 인증하면 직원에게 보여 줄 완료 화면이 나온다.
 * params: { placeType, placeId }
 */
const BenefitCertifyScreen = ({ navigation, route }) => {
  const { placeType, placeId } = route.params;
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { user } = useAuth();

  const [place, setPlace] = useState(undefined); // undefined = 불러오는 중, null = 없는 가게
  const [records, setRecords] = useState([]);
  const [usedKeys, setUsedKeys] = useState(new Set());
  const [selectedKey, setSelectedKey] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(null); // { record, at }

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const [shop, { workouts }, used] = await Promise.all([
        placeType === 'cafes' ? firestoreService.getCafeById(placeId) : firestoreService.getFoodById(placeId),
        runningStatsService.loadAllWorkouts({ force: true }), // 방금 달린 기록이 빠지지 않게 새로 읽는다
        benefitService.getUsedKeys(user.uid, placeId).catch(() => new Set()),
      ]);
      if (!alive) return;
      setPlace(shop || null);
      setUsedKeys(used);
      // 오늘 기록만, 최근 것부터
      setRecords(workouts.filter((w) => getCertifyStatus(w, { usedKeys: new Set() }).ok));
    };
    load().catch(() => { if (alive) setPlace(null); });
    return () => { alive = false; };
  }, [placeType, placeId, user.uid]);

  const minKm = parseBenefitMinKm(place?.runningCertificationBenefit);
  const selected = records.find((r) => getRecordKey(r) === selectedKey) || null;

  const handleCertify = async () => {
    if (!selected || submitting) return;
    setSubmitting(true);
    try {
      // QR 사진만으로 다른 곳에서 인증하지 못하게, 가게 근처에 있는지 확인한다
      const shopCoords = getItemCoords(place);
      if (shopCoords) {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!permission.granted) {
          Alert.alert('위치 권한이 필요해요', '가게에 있는지 확인하려면 위치 권한을 허용해 주세요.');
          return;
        }
        const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (getDistanceMeters(position.coords, shopCoords) > NEAR_SHOP_RADIUS_M) {
          Alert.alert('가게 근처에서 인증해 주세요', `${place.name}에서 ${NEAR_SHOP_RADIUS_M}m 안에 있을 때 인증할 수 있어요.`);
          return;
        }
      }
      await benefitService.redeem({ userId: user.uid, userName: user.displayName, place, placeType, record: selected });
      setDone({ record: selected, at: new Date() });
    } catch (error) {
      console.error('❌ 러닝 혜택 인증 실패:', error);
      Alert.alert('인증하지 못했어요', '이미 사용한 기록이거나 연결이 불안정해요. 다시 시도해 주세요.');
    } finally {
      setSubmitting(false);
    }
  };

  const header = (
    <View style={styles.header}>
      <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="닫기">
        <Ionicons name="close" size={24} color={colors.TEXT} />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>러닝 혜택 인증</Text>
      <View style={styles.backButton} />
    </View>
  );

  if (place === undefined) {
    return <SafeAreaView style={styles.container}>{header}<ActivityIndicator color={colors.PRIMARY} style={styles.loading} /></SafeAreaView>;
  }
  if (place === null) {
    return <SafeAreaView style={styles.container}>{header}<Text style={styles.empty}>가게 정보를 찾지 못했어요. QR을 다시 찍어 주세요.</Text></SafeAreaView>;
  }

  if (done) {
    return (
      <SafeAreaView style={styles.container}>
        {header}
        <View style={styles.doneWrap}>
          <Ionicons name="checkmark-circle" size={72} color={colors.PRIMARY} />
          <Text style={styles.doneTitle} accessibilityRole="header">러닝 인증 완료</Text>
          <Text style={styles.doneShop}>{place.name}</Text>
          <View style={styles.doneCard}>
            <Text style={styles.doneDistance}>{formatKm(getWorkoutDistanceMeters(done.record), 2)}km</Text>
            <Text style={styles.doneMeta}>오늘 {formatTime(done.record.startTime)}에 달린 기록</Text>
            {!!place.runningCertificationBenefit && <Text style={styles.doneBenefit}>{place.runningCertificationBenefit}</Text>}
          </View>
          <Text style={styles.doneHint}>이 화면을 직원에게 보여 주세요 · {formatTime(done.at)} 인증</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {header}
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.placeName}>{place.name}</Text>
        {!!place.runningCertificationBenefit && (
          <View style={styles.benefitBox}>
            <Text style={styles.benefitText}>{place.runningCertificationBenefit}</Text>
          </View>
        )}
        <Text style={styles.sectionTitle}>오늘 달린 기록</Text>
        {records.length === 0 ? (
          <Text style={styles.empty}>오늘 달린 기록이 아직 없어요. 달리고 나서 다시 QR을 찍어 주세요.</Text>
        ) : records.map((record) => {
          const key = getRecordKey(record);
          const status = getCertifyStatus(record, { minKm, usedKeys });
          const isSelected = key === selectedKey;
          return (
            <TouchableOpacity
              key={key}
              style={[styles.record, isSelected && styles.recordSelected, !status.ok && styles.recordDisabled]}
              onPress={() => setSelectedKey(key)}
              disabled={!status.ok}
              activeOpacity={0.85}
              accessibilityRole="radio"
              accessibilityState={{ selected: isSelected, disabled: !status.ok }}
            >
              <View style={styles.recordMain}>
                <Text style={styles.recordTitle}>{formatKm(getWorkoutDistanceMeters(record), 2)}km</Text>
                <Text style={styles.recordSub}>
                  {formatTime(record.startTime)} 시작 · {record.sourceLabel || 'RunOn'}{status.ok ? '' : ` · ${status.reason}`}
                </Text>
              </View>
              {status.ok && (
                <Ionicons
                  name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                  size={22}
                  color={isSelected ? colors.PRIMARY : colors.TEXT_SECONDARY}
                />
              )}
            </TouchableOpacity>
          );
        })}
        <Text style={styles.notice}>기록 하나는 이 가게에서 한 번만 쓸 수 있어요.</Text>
      </ScrollView>
      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.submitButton, (!selected || submitting) && styles.submitDisabled]}
          onPress={handleCertify}
          disabled={!selected || submitting}
        >
          {submitting
            ? <ActivityIndicator size="small" color={colors.ON_PRIMARY} />
            : <Text style={styles.submitText}>인증하기</Text>}
        </TouchableOpacity>
      </View>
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
  loading: {
    marginTop: 48,
  },
  content: {
    padding: 20,
    gap: 12,
  },
  placeName: {
    fontSize: 22,
    fontFamily: 'Pretendard-Bold',
    color: colors.TEXT,
  },
  benefitBox: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: colors.SURFACE,
  },
  benefitText: {
    fontSize: 15,
    lineHeight: 21,
    color: colors.TEXT,
  },
  sectionTitle: {
    marginTop: 8,
    fontSize: 15,
    fontFamily: 'Pretendard-Bold',
    color: colors.TEXT,
  },
  empty: {
    padding: 24,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    color: colors.TEXT_SECONDARY,
  },
  record: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: colors.CARD,
  },
  recordSelected: {
    borderColor: colors.PRIMARY,
  },
  recordDisabled: {
    opacity: 0.5,
  },
  recordMain: {
    flex: 1,
    gap: 2,
  },
  recordTitle: {
    fontSize: 17,
    fontFamily: 'Pretendard-Bold',
    color: colors.TEXT,
  },
  recordSub: {
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
  },
  notice: {
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
  },
  footer: {
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  submitButton: {
    height: 56,
    borderRadius: 16,
    backgroundColor: colors.PRIMARY,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitDisabled: {
    opacity: 0.4,
  },
  submitText: {
    fontSize: 17,
    fontFamily: 'Pretendard-Bold',
    color: colors.ON_PRIMARY,
  },
  doneWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  doneTitle: {
    fontSize: 28,
    fontFamily: 'Pretendard-Bold',
    color: colors.TEXT,
  },
  doneShop: {
    fontSize: 17,
    color: colors.TEXT_SECONDARY_STRONG,
  },
  doneCard: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    padding: 20,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.PRIMARY,
    backgroundColor: colors.CARD,
  },
  doneDistance: {
    fontSize: 34,
    fontFamily: 'Pretendard-Bold',
    color: colors.TEXT,
    fontVariant: ['tabular-nums'],
  },
  doneMeta: {
    fontSize: 14,
    color: colors.TEXT_SECONDARY,
  },
  doneBenefit: {
    marginTop: 6,
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
    color: colors.TEXT,
  },
  doneHint: {
    marginTop: 8,
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
  },
});

export default BenefitCertifyScreen;
