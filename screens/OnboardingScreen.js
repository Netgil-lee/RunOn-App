import React, { useState, useRef, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Platform,
  KeyboardAvoidingView,
  TextInput,
  Image,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import firestoreService from '../services/firestoreService';
import OnboardingBioInput from '../components/OnboardingBioInput';
import {
  HAN_RIVER_PARKS,
  RIVER_SIDES,
  RUNNING_LEVELS,
  TIME_OPTIONS,
  RUNNING_STYLE_OPTIONS,
  SEASON_OPTIONS,
  GOAL_OPTIONS,
} from '../constants/onboardingOptions';
import {
  ONBOARDING_STEP_COUNT,
  calculateAge,
  canProceedOnboardingStep,
} from '../utils/onboardingSteps';
import { useTheme } from '../contexts/ThemeContext';

// 스펙: design/onboarding-redesign/README.md
const STEPS = Array.from({ length: ONBOARDING_STEP_COUNT }, (_, i) => i + 1);
const shortParkName = (name) => name.replace('한강공원', '');

const OnboardingScreen = ({ navigation }) => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();

  const [currentStep, setCurrentStep] = useState(1);
  const [isBusy, setIsBusy] = useState(false);
  const scrollViewRef = useRef(null);

  // completeOnboarding(AuthContext)이 이 모양 그대로 Firestore에 올린다
  const [formData, setFormData] = useState({
    profileImage: null,
    nickname: '',
    bio: '',
    gender: '',
    birthDate: '',
    runningLevel: '',
    averagePace: '',
    preferredCourses: [],
    preferredTimes: [],
    runningStyles: [],
    favoriteSeasons: [],
    currentGoals: [],
  });

  const setField = (key, value) => setFormData((prev) => ({ ...prev, [key]: value }));
  const toggleIn = (key, id) =>
    setFormData((prev) => ({
      ...prev,
      [key]: prev[key].includes(id) ? prev[key].filter((x) => x !== id) : [...prev[key], id],
    }));

  const canProceed = canProceedOnboardingStep(currentStep, formData);
  const age = calculateAge(formData.birthDate);

  // 프로필 이미지 선택
  const pickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (status !== 'granted') {
      Alert.alert('권한 필요', '갤러리 접근 권한이 필요합니다.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });

    if (!result.canceled) {
      setField('profileImage', result.assets[0].uri);
    }
  };

  // 카메라로 사진 찍기
  const takePhoto = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();

    if (status !== 'granted') {
      Alert.alert('권한 필요', '카메라 접근 권한이 필요합니다.');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });

    if (!result.canceled) {
      setField('profileImage', result.assets[0].uri);
    }
  };

  const showImagePicker = () => {
    Alert.alert('프로필 사진 선택', '어떤 방법으로 사진을 선택하시겠어요?', [
      { text: '취소', style: 'cancel' },
      { text: '갤러리', onPress: pickImage },
      { text: '카메라', onPress: takePhoto },
    ]);
  };

  const goToStep = (step) => {
    setCurrentStep(step);
    scrollViewRef.current?.scrollTo({ y: 0, animated: false });
  };

  // 닉네임이 이미 쓰이고 있으면 알리고 false
  const confirmNicknameAvailable = async () => {
    const result = await firestoreService.checkNicknameAvailability(formData.nickname.trim());
    if (!result.available) {
      Alert.alert('닉네임 중복', result.reason || '이미 사용 중인 닉네임입니다.');
    }
    return result.available;
  };

  const handleNext = async () => {
    if (!canProceed || isBusy) return;

    setIsBusy(true);
    try {
      if (currentStep === 1) {
        // 중복 닉네임을 마지막 단계가 아니라 여기서 걸러 낸다
        if (!(await confirmNicknameAvailable())) return;
      }

      if (currentStep < ONBOARDING_STEP_COUNT) {
        goToStep(currentStep + 1);
        return;
      }

      // 마지막 단계: 그 사이 다른 사람이 같은 닉네임을 썼을 수 있어 한 번 더 확인
      if (currentStep !== 1 && !(await confirmNicknameAvailable())) {
        goToStep(1);
        return;
      }

      // 권한 확인 화면(AppIntro)의 completeOnboarding이 읽어 Firestore에 올린다
      await AsyncStorage.setItem('onboarding_form_data', JSON.stringify(formData));
      navigation.replace('AppIntro', { nickname: formData.nickname.trim() });
    } catch (error) {
      console.error('온보딩 진행 실패:', error);
      Alert.alert('잠시 후 다시 시도해 주세요', '인터넷 연결을 확인한 뒤 다시 눌러 주세요.');
    } finally {
      setIsBusy(false);
    }
  };

  const renderChip = (label, selected, onPress, extraStyle, sub) => (
    <TouchableOpacity
      key={label}
      style={[styles.chip, selected && styles.chipOn, extraStyle]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
    >
      {selected && !sub && <Ionicons name="checkmark" size={16} color={colors.TEXT} />}
      <Text style={[styles.chipText, selected && styles.chipTextOn]}>{label}</Text>
      {sub ? <Text style={styles.chipSub}>{sub}</Text> : null}
    </TouchableOpacity>
  );

  const renderChipGroup = (title, options, key, getLabel = (o) => o.title) => (
    <View>
      <Text style={styles.groupTitle}>{title}</Text>
      <View style={styles.chipWrap}>
        {options.map((o) =>
          renderChip(getLabel(o), formData[key].includes(o.id), () => toggleIn(key, o.id))
        )}
      </View>
    </View>
  );

  // 1단계: 기본 정보
  const renderStep1 = () => (
    <View style={styles.step}>
      <View>
        <Text style={styles.title}>어떻게 불러 드릴까요?</Text>
        <Text style={styles.subtitle}>모임에서 다른 러너에게 보이는 정보예요.</Text>
      </View>

      <View style={styles.photoRow}>
        <TouchableOpacity
          style={styles.photoButton}
          onPress={showImagePicker}
          accessibilityRole="button"
          accessibilityLabel="프로필 사진 추가 (선택)"
        >
          {formData.profileImage ? (
            <Image source={{ uri: formData.profileImage }} style={styles.photo} />
          ) : (
            <Ionicons name="camera-outline" size={26} color={colors.TEXT_SECONDARY} />
          )}
        </TouchableOpacity>
        <View style={styles.photoTextBox}>
          <Text style={styles.photoTitle}>프로필 사진</Text>
          <Text style={styles.hint}>선택 사항이에요. 나중에 추가해도 돼요.</Text>
        </View>
      </View>

      <View>
        <View style={styles.labelRow}>
          <Text style={styles.label}>닉네임</Text>
          <Text style={styles.hint}>{formData.nickname.length}/8</Text>
        </View>
        <OnboardingBioInput
          nicknameOnly
          inputStyle={styles.nicknameInput}
          nickname={formData.nickname}
          onChangeNickname={(nickname) => setField('nickname', nickname)}
          colors={{
            TEXT: colors.TEXT,
            PRIMARY: colors.PRIMARY,
            CARD: colors.CARD,
            TEXT_SECONDARY: colors.TEXT_SECONDARY,
            ERROR: colors.ERROR,
            SUCCESS: colors.SUCCESS,
          }}
        />
      </View>

      <View>
        <Text style={styles.label}>성별</Text>
        <View style={styles.row}>
          {renderChip('남성', formData.gender === 'male', () => setField('gender', 'male'), styles.genderChip)}
          {renderChip('여성', formData.gender === 'female', () => setField('gender', 'female'), styles.genderChip)}
        </View>
      </View>

      <View>
        <Text style={styles.label}>생년월일</Text>
        <View style={styles.birthRow}>
          <TextInput
            style={[styles.input, styles.birthInput]}
            value={formData.birthDate}
            onChangeText={(text) => setField('birthDate', text.replace(/[^0-9]/g, '').slice(0, 6))}
            placeholder="920101"
            placeholderTextColor={colors.TEXT_SECONDARY}
            keyboardType="number-pad"
            maxLength={6}
          />
          {age !== null && <Text style={styles.ageText}>만 {age}세</Text>}
        </View>
        <Text style={[styles.hint, styles.hintBelow]}>숫자 6자리 (예: 920101)</Text>
      </View>

      <View>
        <View style={styles.labelRow}>
          <Text style={styles.label}>한 줄 소개 (선택)</Text>
          <Text style={styles.hint}>{formData.bio.length}/30</Text>
        </View>
        <TextInput
          style={styles.input}
          value={formData.bio}
          onChangeText={(bio) => setField('bio', bio)}
          placeholder="예: 주말 아침 반포에서 달려요"
          placeholderTextColor={colors.TEXT_SECONDARY}
          maxLength={30}
          returnKeyType="done"
        />
      </View>
    </View>
  );

  // 2단계: 러닝 레벨
  const renderStep2 = () => (
    <View style={styles.step}>
      <View>
        <Text style={styles.title}>평소 어느 정도로{'\n'}달리세요?</Text>
        <Text style={styles.subtitle}>주간 목표 거리의 기본값으로 쓰여요.</Text>
      </View>
      <View style={styles.levelList}>
        {RUNNING_LEVELS.map((level) => {
          const selected = formData.runningLevel === level.id;
          return (
            <TouchableOpacity
              key={level.id}
              style={[styles.levelCard, selected && styles.levelCardOn]}
              onPress={() =>
                setFormData((prev) => ({ ...prev, runningLevel: level.id, averagePace: level.pace }))
              }
              accessibilityRole="radio"
              accessibilityState={{ selected }}
            >
              <Ionicons
                name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                size={24}
                color={selected ? colors.TEXT : colors.TEXT_SECONDARY}
              />
              <View style={styles.levelBody}>
                <View style={styles.levelHead}>
                  <Text style={styles.levelTitle}>{level.title}</Text>
                  <Text style={styles.levelPace}>{level.pace}</Text>
                </View>
                <Text style={styles.levelDescription}>{level.description.replace('\n', ' ')}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );

  // 3단계: 주로 달리는 곳
  const renderStep3 = () => (
    <View style={styles.step}>
      <View>
        <Text style={styles.title}>주로 어디서 달리세요?</Text>
        <Text style={styles.subtitle}>여러 곳을 골라도 돼요.</Text>
      </View>
      {renderChipGroup(
        '많이 찾는 한강공원',
        HAN_RIVER_PARKS.filter((p) => p.popular),
        'preferredCourses',
        (p) => shortParkName(p.name)
      )}
      {renderChipGroup(
        '다른 한강공원',
        HAN_RIVER_PARKS.filter((p) => !p.popular),
        'preferredCourses',
        (p) => shortParkName(p.name)
      )}
      {renderChipGroup('하천', RIVER_SIDES, 'preferredCourses', (r) => r.name)}
    </View>
  );

  // 4단계: 러닝 취향 (시간·스타일·계절·목표)
  const renderStep4 = () => (
    <View style={styles.step}>
      <View>
        <Text style={styles.title}>러닝 취향을 알려 주세요</Text>
        <Text style={styles.subtitle}>항목마다 하나 이상 골라 주세요.</Text>
      </View>
      <View>
        <Text style={styles.groupTitle}>달리는 시간</Text>
        <View style={styles.chipWrap}>
          {TIME_OPTIONS.map((o) =>
            renderChip(
              o.title,
              formData.preferredTimes.includes(o.id),
              () => toggleIn('preferredTimes', o.id),
              styles.timeChip,
              o.time.replace('-', '~')
            )
          )}
        </View>
      </View>
      {renderChipGroup('러닝 스타일', RUNNING_STYLE_OPTIONS, 'runningStyles')}
      {renderChipGroup('좋아하는 계절', SEASON_OPTIONS, 'favoriteSeasons')}
      {renderChipGroup('지금 목표', GOAL_OPTIONS, 'currentGoals')}
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => goToStep(currentStep - 1)}
          disabled={currentStep === 1 || isBusy}
          accessibilityRole="button"
          accessibilityLabel="이전 단계"
        >
          <Ionicons
            name="chevron-back"
            size={24}
            color={currentStep === 1 ? colors.BORDER : colors.TEXT}
          />
        </TouchableOpacity>
        <View
          style={styles.progress}
          accessible
          accessibilityLabel={`${ONBOARDING_STEP_COUNT}단계 중 ${currentStep}단계`}
        >
          {STEPS.map((step) => (
            <View key={step} style={[styles.segment, step <= currentStep && styles.segmentOn]} />
          ))}
        </View>
        <Text style={styles.stepCount}>
          {currentStep}/{ONBOARDING_STEP_COUNT}
        </Text>
      </View>

      {/* Android: automaticallyAdjustKeyboardInsets가 없어 기존처럼 KeyboardAvoidingView로 감싼다 */}
      <KeyboardAvoidingView
        style={styles.scrollView}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
      <ScrollView
        ref={scrollViewRef}
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {currentStep === 1 && renderStep1()}
        {currentStep === 2 && renderStep2()}
        {currentStep === 3 && renderStep3()}
        {currentStep === 4 && renderStep4()}
      </ScrollView>
      </KeyboardAvoidingView>

      {/* 하단 여백은 내비게이션바 높이(insets.bottom)만큼 더한다 */}
      <View style={[styles.footer, { paddingBottom: 16 + insets.bottom }]}>
        {currentStep === 3 && formData.preferredCourses.length > 0 && (
          <Text style={styles.selectedCount}>{formData.preferredCourses.length}곳 선택됨</Text>
        )}
        <TouchableOpacity
          style={[styles.nextButton, (!canProceed || isBusy) && styles.nextButtonDisabled]}
          onPress={handleNext}
          disabled={!canProceed || isBusy}
          accessibilityRole="button"
        >
          {isBusy ? (
            <ActivityIndicator color={colors.ON_PRIMARY} />
          ) : (
            <Text style={styles.nextButtonText}>다음</Text>
          )}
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
    paddingLeft: 8,
    paddingRight: 20,
    paddingTop: 8,
    gap: 12,
  },
  backButton: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  progress: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
  },
  segment: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.BORDER,
  },
  segmentOn: {
    backgroundColor: colors.PRIMARY,
  },
  stepCount: {
    fontSize: 14,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 24,
  },
  step: {
    gap: 22,
  },
  title: {
    fontSize: 26,
    lineHeight: 34,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  subtitle: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 22,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  label: {
    fontSize: 14,
    color: colors.TEXT_SECONDARY_STRONG,
    fontFamily: 'Pretendard-SemiBold',
    marginBottom: 8,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  hint: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  hintBelow: {
    marginTop: 8,
  },
  input: {
    height: 52,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: colors.SURFACE,
    color: colors.TEXT,
    fontSize: 17,
    paddingHorizontal: 16,
    fontFamily: 'Pretendard-Regular',
  },
  // OnboardingBioInput의 고정 색 입력칸을 테마 색으로 덮어쓴다
  nicknameInput: {
    height: 52,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: colors.SURFACE,
    fontSize: 17,
    paddingVertical: 0,
    paddingHorizontal: 16,
    fontFamily: 'Pretendard-Regular',
  },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  photoButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.TEXT_SECONDARY,
    backgroundColor: colors.SURFACE,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  photo: {
    width: 72,
    height: 72,
  },
  photoTextBox: {
    flex: 1,
  },
  photoTitle: {
    fontSize: 16,
    color: colors.TEXT,
    fontFamily: 'Pretendard-SemiBold',
    marginBottom: 2,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  genderChip: {
    flex: 1,
    height: 50,
    borderRadius: 12,
    justifyContent: 'center',
  },
  birthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  birthInput: {
    flex: 1,
  },
  ageText: {
    fontSize: 15,
    color: colors.TEXT_SECONDARY_STRONG,
    fontFamily: 'Pretendard-SemiBold',
  },
  groupTitle: {
    fontSize: 14,
    color: colors.TEXT_SECONDARY_STRONG,
    fontFamily: 'Pretendard-SemiBold',
    marginBottom: 10,
  },
  chipWrap: {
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  chipOn: {
    borderColor: colors.PRIMARY,
    backgroundColor: colors.PRIMARY + '22',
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
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  // 두 칸씩: (전체 - 간격 8) / 2
  timeChip: {
    width: '48.8%',
    height: 58,
    borderRadius: 14,
    justifyContent: 'space-between',
  },
  levelList: {
    gap: 12,
  },
  levelCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: colors.SURFACE,
  },
  levelCardOn: {
    borderColor: colors.PRIMARY,
    backgroundColor: colors.PRIMARY + '22',
  },
  levelBody: {
    flex: 1,
  },
  levelHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 8,
  },
  levelTitle: {
    fontSize: 18,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  levelPace: {
    fontSize: 14,
    color: colors.TEXT_SECONDARY_STRONG,
    fontFamily: 'Pretendard-SemiBold',
  },
  levelDescription: {
    marginTop: 6,
    fontSize: 14,
    lineHeight: 20,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
    gap: 12,
  },
  selectedCount: {
    textAlign: 'center',
    fontSize: 14,
    color: colors.TEXT_SECONDARY_STRONG,
    fontFamily: 'Pretendard-Regular',
  },
  nextButton: {
    height: 54,
    borderRadius: 14,
    backgroundColor: colors.PRIMARY,
    justifyContent: 'center',
    alignItems: 'center',
  },
  nextButtonDisabled: {
    opacity: 0.45,
  },
  nextButtonText: {
    fontSize: 17,
    color: colors.ON_PRIMARY,
    fontFamily: 'Pretendard-Bold',
  },
});

export default OnboardingScreen;
