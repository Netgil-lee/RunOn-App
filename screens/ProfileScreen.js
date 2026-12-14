import React, { useEffect, useState, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Modal,
  TextInput,
  ActivityIndicator,
  Image,
  Switch,
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../contexts/AuthContext';
import { useNotificationSettings } from '../contexts/NotificationSettingsContext';
import { useEvents } from '../contexts/EventContext';
import { useCommunity } from '../contexts/CommunityContext';
import AppBar from '../components/AppBar';
import { doc, getDoc, updateDoc, getFirestore } from 'firebase/firestore';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import PreferenceChipGroup from '../components/profile/PreferenceChipGroup';
import {
  PreferenceCard,
  ActivityStatsRow,
  MannerScoreCard,
  TagBarsCard,
} from '../components/profile/ProfileSections';
import RunningTypeIcon from '../components/RunningTypeIcon';
import useRunningType from '../hooks/useRunningType';
import { getRunningType } from '../utils/runningType';
import { buildProfileMeta } from '../utils/profileView';
import evaluationService from '../services/evaluationService';
import storageService from '../services/storageService';
import mannerDistanceService from '../services/mannerDistanceService';
import MannerDistanceDisplay from '../components/MannerDistanceDisplay';
import { useTheme } from '../contexts/ThemeContext';
import {
  HAN_RIVER_PARKS, 
  RIVER_SIDES, 
  RUNNING_LEVELS, 
  TIME_OPTIONS,
  RUNNING_STYLE_OPTIONS,
  SEASON_OPTIONS,
  GOAL_OPTIONS,
  getLevelInfo,
} from '../constants/onboardingOptions';
import { useTabBarSpace } from '../constants/layout';








// 안전한 가입일 포맷 함수
const getJoinDate = (createdAt) => {
  if (!createdAt) return '-';
  let dateObj;
  if (typeof createdAt === 'string') {
    dateObj = new Date(createdAt);
  } else if (createdAt.toDate) {
    dateObj = createdAt.toDate();
  } else {
    dateObj = createdAt;
  }
  if (!dateObj || isNaN(dateObj)) return '-';
  return `${dateObj.getFullYear()}.${String(dateObj.getMonth() + 1).padStart(2, '0')}.${String(dateObj.getDate()).padStart(2, '0')}`;
};

// 주민등록번호 6자리를 나이로 계산하는 함수
const calculateAge = (birthDate) => {
  if (!birthDate) return null;
  
  try {
    // 기존 YYYY-MM-DD 형식인지 확인
    if (birthDate.length === 10 && birthDate.includes('-')) {
      const [year, month, day] = birthDate.split('-').map(Number);
      const birth = new Date(year, month - 1, day);
      const today = new Date();
      
      let age = today.getFullYear() - birth.getFullYear();
      const monthDiff = today.getMonth() - birth.getMonth();
      
      if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
        age--;
      }
      
      return age;
    }
    
    // 새로운 YYMMDD 형식 처리
    if (birthDate.length === 6) {
      const year = parseInt(birthDate.substring(0, 2));
      const month = parseInt(birthDate.substring(2, 4));
      const day = parseInt(birthDate.substring(4, 6));
      
      // 한국 주민등록번호 기준: 실제 나이 계산을 위한 보정
      let fullYear;
      const currentYear = new Date().getFullYear();
      const currentYearLastTwo = currentYear % 100; // 2024 → 24
      
      // 간단한 규칙: 00-24는 2000년대, 25-99는 1900년대
      if (year >= 0 && year <= currentYearLastTwo) {
        // 00-24: 2000년대로 처리 (2000-2024)
        fullYear = 2000 + year;
      } else {
        // 25-99: 1900년대로 처리 (1925-1999)
        fullYear = 1900 + year;
      }
      
      const birth = new Date(fullYear, month - 1, day);
      const today = new Date();
      
      let age = today.getFullYear() - birth.getFullYear();
      const monthDiff = today.getMonth() - birth.getMonth();
      
      if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
        age--;
      }
      
      return age;
    }
    
    return null;
  } catch (error) {
    return null;
  }
};

// 소개를 쓰지 않은 프로필에 들어가는 안내용 기본 문구 (실제 소개로 취급하지 않는다)
const BIO_PLACEHOLDER = '자기소개를 입력해주세요.';

const normalizeInstagramId = (value = '') => {
  return value
    .trim()
    .replace(/^@+/, '')
    .replace(/\s+/g, '');
};




const ProfileScreen = ({ navigation }) => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  // 떠 있는 탭바에 마지막 콘텐츠가 가리지 않도록 띄울 높이
  const tabBarSpace = useTabBarSpace();
  const { user, logout, updateUserProfile } = useAuth();
  const { isTabEnabled, isNotificationTypeEnabled } = useNotificationSettings();
  const { hasMeetingNotification } = useEvents();
  const { hasCommunityNotification } = useCommunity();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [profile, setProfile] = useState(null);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editData, setEditData] = useState({});
  const [loading, setLoading] = useState(true);
  const [settingsVisible, setSettingsVisible] = useState(false);
  
  // 모달 오버레이 페이드 애니메이션
  const editModalBackdropOpacity = useRef(new Animated.Value(0)).current;
  const settingsModalBackdropOpacity = useRef(new Animated.Value(0)).current;
  const [settings, setSettings] = useState({
    notifications: true,
    vibration: false,
    darkMode: false,
    accountEmail: user?.email || '',
  });
  const [activeTab, setActiveTab] = useState('runningProfile'); // 'runningProfile' 또는 'community'
  const [mannerDistance, setMannerDistance] = useState(null);
  const [socialModalVisible, setSocialModalVisible] = useState(false);
  const [socialAccountInput, setSocialAccountInput] = useState('');
  const [isSavingSocialAccount, setIsSavingSocialAccount] = useState(false);

  // 실제 알림 데이터 (NotificationScreen과 동일)
  const [notifications] = useState({
    general: [],
    meeting: [],
    chat: []
  });

  // 설정에 따라 필터링된 알림 가져오기
  const getFilteredNotifications = (tabType) => {
    if (!isTabEnabled(tabType)) {
      return [];
    }
    
    return notifications[tabType].filter(notif => 
      isNotificationTypeEnabled(notif.type)
    );
  };

  // 읽지 않은 알림 카운트 계산 (필터링된 알림 기준)
  const getUnreadCount = (tabType) => {
    return getFilteredNotifications(tabType).filter(notif => !notif.isRead).length;
  };

  const getTotalUnreadCount = () => {
    // Context 상태를 사용하여 알림 카운트 계산
    let totalCount = 0;
    
    // 모임 알림
    if (hasMeetingNotification) {
      totalCount += 1;
    }
    
    // 커뮤니티 알림
    if (hasCommunityNotification) {
      totalCount += 1;
    }
    
    return totalCount;
  };

  // 커뮤니티 이력(실제 데이터)
  const [activity, setActivity] = useState({
    totalParticipated: 0,
    thisMonth: 0,
    hostedEvents: 0,
    mannerScore: 5.0, // 초기값 5.0
    tags: [],
  });
  const runningType = useRunningType(user?.uid, profile ? (profile.runningType ?? null) : undefined, activity);

  // 매너거리 데이터 가져오기
  const fetchMannerDistance = async () => {
    if (!user?.uid) return;
    
    try {
      const distanceData = await mannerDistanceService.getUserMannerDistance(user.uid);
      
      if (distanceData) {
        setMannerDistance(distanceData);
      } else {
        // 매너거리 데이터가 없으면 마이그레이션 시도
        console.log('매너거리 데이터가 없음, 마이그레이션 시도');
        const migratedData = await mannerDistanceService.migrateUserToMannerDistance(user.uid);
        if (migratedData) {
          setMannerDistance(migratedData);
        }
      }
    } catch (error) {
      console.error('매너거리 데이터 가져오기 실패:', error);
    }
  };

  // 모달 애니메이션 효과
  useEffect(() => {
    if (editModalVisible) {
      Animated.timing(editModalBackdropOpacity, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }).start();
    } else {
      Animated.timing(editModalBackdropOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start();
    }
  }, [editModalVisible, editModalBackdropOpacity]);

  useEffect(() => {
    if (settingsVisible) {
      Animated.timing(settingsModalBackdropOpacity, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }).start();
    } else {
      Animated.timing(settingsModalBackdropOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start();
    }
  }, [settingsVisible, settingsModalBackdropOpacity]);

  useEffect(() => {
    const fetchProfile = async () => {
      // if (__DEV__) {
      //   console.log('🔄 ProfileScreen: fetchProfile 호출됨', { 
      //     user: !!user, 
      //     userUid: user?.uid
      //   });
      // }
      
      if (!user) {
        // if (__DEV__) {
        //   console.log('❌ ProfileScreen: 사용자가 없습니다. 기본 프로필 설정');
        // }
        setProfile({
          displayName: '사용자',
          bio: '자기소개를 입력해주세요.',
          runningProfile: {
            level: 'beginner',
            pace: '6:00',
            preferredCourses: [],
            preferredTimes: [],
            runningStyles: [],
            favoriteSeasons: [],
            currentGoals: []
          }
        });
        setActivity({
          totalParticipated: 0,
          thisMonth: 0,
          hostedEvents: 0,
          mannerScore: 5.0,
          tags: [],
        });
        setLoading(false);
        return;
      }
      
      // console.log('🔄 ProfileScreen: 프로필 데이터 로딩 시작', { 
      //   uid: user.uid
      // });
      
      setLoading(true);
      
      try {
        // console.log('📊 실제 사용자: Firestore에서 프로필 데이터 가져오기 시작');
        const db = getFirestore();
        const userRef = doc(db, 'users', user.uid);
        const snap = await getDoc(userRef);
        
        if (snap.exists()) {
          const profileData = snap.data();
          // console.log('✅ 실제 사용자: Firestore에서 프로필 데이터 가져옴', profileData);
          
          // 온보딩 데이터가 있는지 확인
          const onboardingProfile = profileData.profile;
          // console.log('🔍 온보딩 프로필 데이터:', onboardingProfile);
          
          // Firestore Timestamp 객체를 안전하게 처리하고 온보딩 데이터 매핑
          const processedProfile = {
            ...profileData,
            // 온보딩에서 저장한 프로필 데이터가 있으면 우선 사용
            displayName: onboardingProfile?.nickname || profileData.displayName || user.displayName,
            bio: onboardingProfile?.bio || profileData.bio || '자기소개를 입력해주세요.',
            gender: onboardingProfile?.gender || profileData.gender || '',
            birthDate: onboardingProfile?.birthDate || profileData.birthDate || '',
            instagramId: onboardingProfile?.instagramId || profileData.instagramId || '',
            profileImage: onboardingProfile?.profileImage || profileData.profileImage,
            // 러닝 프로필 데이터 매핑
            runningProfile: {
              level: onboardingProfile?.runningLevel || profileData.runningProfile?.level || 'beginner',
              pace: onboardingProfile?.averagePace || profileData.runningProfile?.pace || '6:00',
              preferredCourses: onboardingProfile?.preferredCourses || profileData.runningProfile?.preferredCourses || [],
              preferredTimes: onboardingProfile?.preferredTimes || profileData.runningProfile?.preferredTimes || [],
              runningStyles: onboardingProfile?.runningStyles || profileData.runningProfile?.runningStyles || [],
              favoriteSeasons: onboardingProfile?.favoriteSeasons || profileData.runningProfile?.favoriteSeasons || [],
              currentGoals: onboardingProfile?.currentGoals || profileData.runningProfile?.currentGoals || []
            },
            createdAt: profileData.createdAt?.toDate?.() || profileData.createdAt,
            onboardingCompletedAt: profileData.onboardingCompletedAt?.toDate?.() || profileData.onboardingCompletedAt,
          };
          
          // console.log('📝 처리된 프로필 데이터:', processedProfile);
          setProfile(processedProfile);
        } else {
          // 프로필 데이터가 없는 경우 기본 데이터 설정
          // console.log('⚠️ 실제 사용자: 프로필 데이터가 없습니다. 기본 데이터를 설정합니다.');
          const defaultProfile = {
            displayName: user.displayName,
            bio: '자기소개를 입력해주세요.',
            runningProfile: {
              level: 'beginner',
              pace: '6:00',
              preferredCourses: [],
              preferredTimes: [],
              runningStyles: [],
              favoriteSeasons: [],
              currentGoals: []
            }
          };
          // console.log('📝 실제 사용자: 기본 프로필 데이터 설정', defaultProfile);
          setProfile(defaultProfile);
        }

        // 커뮤니티 통계 가져오기
        // console.log('📊 실제 사용자: 커뮤니티 통계 가져오기 시작');
        const communityStats = await evaluationService.getUserCommunityStats(user.uid);
        
        // 긍정적 태그를 형식에 맞게 변환
        const formattedTags = Object.entries(communityStats.receivedTags || {})
          .map(([tag, count]) => `[${count} #${tag}]`)
          .sort((a, b) => {
            const countA = parseInt(a.match(/\[(\d+)/)[1]);
            const countB = parseInt(b.match(/\[(\d+)/)[1]);
            return countB - countA; // 내림차순 정렬
          });

        // 부정적 태그를 형식에 맞게 변환
        const formattedNegativeTags = Object.entries(communityStats.receivedNegativeTags || {})
          .map(([tag, count]) => `[${count} #${tag}]`)
          .sort((a, b) => {
            const countA = parseInt(a.match(/\[(\d+)/)[1]);
            const countB = parseInt(b.match(/\[(\d+)/)[1]);
            return countB - countA; // 내림차순 정렬
          });

        // 특별상황을 형식에 맞게 변환
        const formattedSpecialSituations = Object.entries(communityStats.receivedSpecialSituations || {})
          .map(([situation, count]) => `[${count} #${situation}]`)
          .sort((a, b) => {
            const countA = parseInt(a.match(/\[(\d+)/)[1]);
            const countB = parseInt(b.match(/\[(\d+)/)[1]);
            return countB - countA; // 내림차순 정렬
          });

        setActivity({
          totalParticipated: communityStats.totalParticipated || 0,
          thisMonth: communityStats.thisMonthParticipated || 0,
          hostedEvents: communityStats.hostedEvents || 0,
          mannerScore: communityStats.averageMannerScore || 5.0, // 기본값 5.0
          mannerScoreCount: communityStats.mannerScoreCount || 0,
          tags: formattedTags,
          negativeTags: formattedNegativeTags,
          specialSituations: formattedSpecialSituations,
        });

        // 매너거리 데이터 가져오기
        await fetchMannerDistance();
      } catch (e) {
        console.error('❌ 실제 사용자: 프로필 로딩 오류:', e);
        Alert.alert('오류', '프로필 정보를 불러오지 못했습니다.');
        
        // 에러 시에도 기본 프로필 데이터 설정
        const errorProfile = {
          displayName: user.displayName || '사용자',
          bio: '자기소개를 입력해주세요.',
          runningProfile: {
            level: 'beginner',
            pace: '6:00',
            preferredCourses: [],
            preferredTimes: [],
            runningStyles: [],
            favoriteSeasons: [],
            currentGoals: []
          }
        };
        // console.log('🔄 실제 사용자: 에러 시 기본 프로필 데이터 설정', errorProfile);
        setProfile(errorProfile);
      } finally {
        // console.log('🏁 ProfileScreen: 프로필 데이터 로딩 완료, loading = false');
        setLoading(false);
      }
    };
    fetchProfile();
  }, [user]);

  const handleMenuPress = () => {
    Alert.alert('메뉴', '메뉴 기능이 곧 추가됩니다!');
  };

  const handleSearchPress = () => {
    navigation.navigate('Search');
  };

  const handleNotificationPress = () => {
    navigation.navigate('Notification');
  };

  const handleProfilePress = () => {
    // 이미 프로필 화면에 있으므로 아무것도 하지 않음
  };

  const handleSettingsPress = () => {
    navigation.navigate('Settings');
  };



  const handleLogout = async () => {
    try {
      setIsLoggingOut(true);
      console.log('🚪 ProfileScreen: 로그아웃 시작');
      await logout();
      console.log('✅ ProfileScreen: 로그아웃 완료');
      // 로그아웃 성공 시 별도 알림 없이 자동으로 로그인 화면으로 이동
    } catch (error) {
      console.error('❌ ProfileScreen: 로그아웃 실패:', error);
      Alert.alert('로그아웃 실패', error.message || '로그아웃 중 오류가 발생했습니다.');
    } finally {
      setIsLoggingOut(false);
    }
  };

  const handleEdit = () => {
    if (profile) {
      // 닉네임은 profile.nickname 또는 profile.displayName에서 가져오기
      const currentNickname = profile.profile?.nickname || profile.displayName || '';
      
      setEditData({
        nickname: currentNickname,
        bio: profile.bio === BIO_PLACEHOLDER ? '' : (profile.bio || ''),
        birthDate: profile.birthDate || '',
        gender: profile.gender || '',
        runningProfile: {
          level: profile.runningProfile?.level || '',
          pace: profile.runningProfile?.pace || '',
          preferredCourses: profile.runningProfile?.preferredCourses || [],
          preferredTimes: profile.runningProfile?.preferredTimes || [],
          runningStyles: profile.runningProfile?.runningStyles || [],
          favoriteSeasons: profile.runningProfile?.favoriteSeasons || [],
          currentGoals: profile.runningProfile?.currentGoals || [],
        }
      });
      setEditModalVisible(true);
    }
  };

  const handleProfileImageEdit = () => {
    Alert.alert(
      '프로필 사진 편집',
      '프로필 사진을 변경하시겠습니까?',
      [
        { text: '취소', style: 'cancel' },
        { text: '갤러리에서 선택', onPress: () => selectImageFromGallery() },
        { text: '카메라로 촬영', onPress: () => takePhotoWithCamera() },
      ]
    );
  };

  const handleOpenSocialModal = () => {
    setSocialAccountInput(profile?.instagramId || '');
    setSocialModalVisible(true);
  };

  const handleSaveSocialAccount = async () => {
    if (!user) return;

    try {
      setIsSavingSocialAccount(true);
      const normalizedInstagramId = normalizeInstagramId(socialAccountInput);

      await updateUserProfile({
        instagramId: normalizedInstagramId
      });

      setProfile(prev => ({
        ...prev,
        instagramId: normalizedInstagramId
      }));

      setSocialModalVisible(false);
    } catch (error) {
      console.error('인스타그램 계정 저장 실패:', error);
      Alert.alert('오류', '소셜 계정 저장 중 오류가 발생했습니다.');
    } finally {
      setIsSavingSocialAccount(false);
    }
  };

  // 갤러리에서 이미지 선택
  const selectImageFromGallery = async () => {
    try {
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

      if (!result.canceled && result.assets && result.assets.length > 0) {
        await uploadProfileImage(result.assets[0].uri);
      }
    } catch (error) {
      console.error('갤러리에서 이미지 선택 실패:', error);
      Alert.alert('오류', '이미지를 선택하는 중 오류가 발생했습니다.');
    }
  };

  // 카메라로 사진 촬영
  const takePhotoWithCamera = async () => {
    try {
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

      if (!result.canceled && result.assets && result.assets.length > 0) {
        await uploadProfileImage(result.assets[0].uri);
      }
    } catch (error) {
      console.error('카메라 촬영 실패:', error);
      Alert.alert('오류', '카메라 촬영 중 오류가 발생했습니다.');
    }
  };

  // 프로필 이미지 업로드
  const uploadProfileImage = async (imageUri) => {
    try {
      setLoading(true);
      
      // 파일 객체 생성
      const imageFile = {
        uri: imageUri,
        type: 'image/jpeg',
        name: `profile_${user.uid}_${Date.now()}.jpg`
      };

      // 파일 검증
      const sizeValidation = storageService.validateFileSize(imageFile);
      if (!sizeValidation.valid) {
        Alert.alert('오류', sizeValidation.error);
        return;
      }

      const typeValidation = storageService.validateFileType(imageFile);
      if (!typeValidation.valid) {
        Alert.alert('오류', typeValidation.error);
        return;
      }

      // Firebase Storage에 업로드
      const uploadResult = await storageService.uploadProfileImage(user.uid, imageFile);
      
      if (uploadResult.success) {
        if (__DEV__) {
          console.log('✅ Storage 업로드 성공, Firestore 업데이트 시작:', uploadResult.url);
        }
        
        // 프로필 정보 업데이트
        await updateUserProfile({
          profileImage: uploadResult.url
        });

        if (__DEV__) {
          console.log('✅ Firestore 업데이트 완료');
        }

        // 로컬 상태 업데이트
        setProfile(prev => ({
          ...prev,
          profileImage: uploadResult.url
        }));

        Alert.alert('성공', '프로필 사진이 업로드되었습니다.');
      } else {
        Alert.alert('오류', '이미지 업로드에 실패했습니다.');
      }
    } catch (error) {
      console.error('프로필 이미지 업로드 실패:', error);
      Alert.alert('오류', '이미지 업로드 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    let retryCount = 0;
    const maxRetries = 3;
    
    while (retryCount < maxRetries) {
      try {
        console.log('💾 프로필 저장 시작 (시도:', retryCount + 1, ')');
        setLoading(true);
        
        // 닉네임 변경 방지: 기존 닉네임과 다르면 원래 닉네임으로 복원
        const originalNickname = profile?.profile?.nickname || profile?.displayName;
        if (editData.nickname !== originalNickname) {
          console.log('⚠️ 닉네임 변경 시도 감지, 원래 닉네임으로 복원:', {
            original: originalNickname,
            attempted: editData.nickname
          });
          setEditData(prev => ({ ...prev, nickname: originalNickname }));
        }
        
        // undefined 값 제거하고 프로필 업데이트 시도 (닉네임 제외)
        const profileUpdateData = {
          // nickname: editData.nickname, // 닉네임은 변경하지 않음
          bio: editData.bio,
          birthDate: editData.birthDate,
          gender: editData.gender,
          runningLevel: editData.runningProfile?.level,
          averagePace: editData.runningProfile?.pace,
          preferredCourses: editData.runningProfile?.preferredCourses,
          preferredTimes: editData.runningProfile?.preferredTimes,
          runningStyles: editData.runningProfile?.runningStyles,
          favoriteSeasons: editData.runningProfile?.favoriteSeasons,
          currentGoals: editData.runningProfile?.currentGoals,
        };
        
        // age는 유효한 값일 때만 추가
        if (editData.age !== undefined && editData.age !== null) {
          profileUpdateData.age = editData.age;
        }
        
        await updateUserProfile(profileUpdateData);
        
        console.log('✅ 프로필 업데이트 성공 (시도:', retryCount + 1, ')');
        
        // 로컬 상태 업데이트 (닉네임은 변경하지 않음)
        setProfile((prev) => ({
          ...prev,
          // displayName: editData.nickname, // 닉네임은 변경하지 않음
          bio: editData.bio,
          birthDate: editData.birthDate,
          gender: editData.gender,
          age: editData.age,
          runningProfile: {
            level: editData.runningProfile?.level,
            pace: editData.runningProfile?.pace,
            preferredCourses: editData.runningProfile?.preferredCourses,
            preferredTimes: editData.runningProfile?.preferredTimes,
            runningStyles: editData.runningProfile?.runningStyles,
            favoriteSeasons: editData.runningProfile?.favoriteSeasons,
            currentGoals: editData.runningProfile?.currentGoals,
          },
        }));
        
        setEditModalVisible(false);
        console.log('✅ 프로필 저장 완료');
        return; // 성공 시 함수 종료
        
      } catch (error) {
        retryCount++;
        console.error('❌ 프로필 저장 실패 (시도:', retryCount, '):', error);
        console.error('❌ 에러 상세:', {
          code: error.code,
          message: error.message,
          environment: __DEV__ ? 'development' : 'production'
        });
        
        if (retryCount >= maxRetries) {
          console.error('❌ 최대 재시도 횟수 초과');
          Alert.alert(
            '프로필 저장 실패', 
            '네트워크 연결을 확인하고 다시 시도해주세요.',
            [
              { text: '다시 시도', onPress: handleSave },
              { text: '취소', style: 'cancel' }
            ]
          );
          return;
        }
        
        // 1초 대기 후 재시도
        console.log('⏳ 재시도 대기 중... (1초)');
        await new Promise(resolve => setTimeout(resolve, 1000));
      } finally {
        if (retryCount >= maxRetries) {
          setLoading(false);
        }
      }
    }
  };

  // console.log('🔄 ProfileScreen 렌더링:', { 
  //   loading, 
  //   profile: !!profile, 
  //   user: !!user,
  //   userUid: user?.uid,
  //   userEmail: user?.email,
  //   profileAge: profile?.age,
  //   profileGender: profile?.gender
  // });
  const currentInstagramId = normalizeInstagramId(profile?.instagramId || '');
  const profileImageUri = [
    user?.photoURL,
    profile?.profileImage,
    profile?.profile?.profileImage
  ].find((url) => typeof url === 'string' && url.startsWith('http')) || null;
  
  const bioText = profile?.bio && profile.bio !== BIO_PLACEHOLDER ? profile.bio : '';
  const profileMeta = buildProfileMeta({
    gender: profile?.gender,
    age: profile?.birthDate ? calculateAge(profile.birthDate) : null,
    joined: getJoinDate(profile?.createdAt),
  });
  // 프로필 수정에서 바꿀 수 없는 정보 한 줄
  const lockedInfo = [
    editData.nickname,
    buildProfileMeta({
      gender: editData.gender,
      age: editData.birthDate ? calculateAge(editData.birthDate) : null,
    }),
  ].filter(Boolean).join(' · ');

  const toggleEditPreference = (key, id) =>
    setEditData((d) => {
      const list = d.runningProfile?.[key] || [];
      return {
        ...d,
        runningProfile: {
          ...d.runningProfile,
          [key]: list.includes(id) ? list.filter((x) => x !== id) : [...list, id],
        },
      };
    });

  if (loading && !profile) {
    // console.log('⏳ ProfileScreen: 로딩 중...');
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator color={colors.PRIMARY} size="large" />
        <Text style={styles.loadingText}>프로필 정보를 불러오는 중...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* AppBar */}
      <AppBar
        user={user}
        title="프로필"
        onProfilePress={handleProfilePress}
        onNotificationPress={handleNotificationPress}
        onSettingsPress={handleSettingsPress}
        onSearchPress={handleSearchPress}
        hideProfile={true}
        unreadCount={getTotalUnreadCount()}
        transparent={true}
      />

      {/* 스크롤 가능한 컨텐츠 */}
      <ScrollView 
        style={styles.scrollView} 
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: tabBarSpace + 20, paddingHorizontal: 0 }}
        scrollEventThrottle={100}
      >
        {/* 상단 프로필 (스펙: design/profile-redesign/README.md) */}
        <View style={styles.pfHeader}>
          <View style={styles.pfHeaderRow}>
            <TouchableOpacity
              style={styles.pfAvatarWrap}
              onPress={handleProfileImageEdit}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="프로필 사진 변경"
            >
              {profileImageUri ? (
                <Image source={{ uri: profileImageUri }} style={styles.pfAvatar} />
              ) : (
                <View style={[styles.pfAvatar, styles.pfAvatarPlaceholder]}>
                  <Ionicons name="person" size={36} color={colors.TEXT_SECONDARY} />
                </View>
              )}
              <View style={styles.pfAvatarBadge}>
                <Ionicons name="camera" size={15} color={colors.ON_PRIMARY} />
              </View>
            </TouchableOpacity>
            <View style={styles.pfHeaderText}>
              <View style={styles.pfNameRow}>
                <Text style={styles.pfName} numberOfLines={1}>{profile?.displayName || '닉네임 없음'}</Text>
                <RunningTypeIcon type={runningType} size={24} />
                <View style={styles.pfLevelBadge}>
                  <Text style={styles.pfLevelBadgeText}>{getLevelInfo(profile?.runningProfile?.level).title}</Text>
                </View>
              </View>
              {!!profileMeta && <Text style={styles.pfMeta}>{profileMeta}</Text>}
              <Text style={[styles.pfBio, !bioText && styles.pfBioEmpty]}>
                {bioText || '한 줄 소개를 추가해 보세요'}
              </Text>
            </View>
          </View>
          <View style={styles.pfActionRow}>
            <TouchableOpacity
              style={[styles.pfOutlineButton, styles.pfOutlineButtonGrow]}
              onPress={handleEdit}
              accessibilityRole="button"
            >
              <Text style={styles.pfOutlineButtonText}>프로필 편집</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.pfOutlineButton}
              onPress={handleOpenSocialModal}
              accessibilityRole="button"
              accessibilityLabel={currentInstagramId ? `인스타그램 계정 ${currentInstagramId}` : '인스타그램 계정 추가'}
            >
              <Ionicons name="logo-instagram" size={18} color={colors.TEXT} />
              <Text style={styles.pfOutlineButtonText} numberOfLines={1}>
                {currentInstagramId || '인스타 추가'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 탭 */}
        <View style={styles.pfTabs}>
          {[
            { id: 'runningProfile', label: '러닝 프로필' },
            { id: 'community', label: '커뮤니티 활동' },
          ].map((tab) => (
            <TouchableOpacity
              key={tab.id}
              style={[styles.pfTab, activeTab === tab.id && styles.pfTabOn]}
              onPress={() => setActiveTab(tab.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === tab.id }}
            >
              <Text style={[styles.pfTabText, activeTab === tab.id && styles.pfTabTextOn]}>{tab.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* 러닝 프로필 탭 */}
        {activeTab === 'runningProfile' && (
          <View style={styles.pfTabContent}>
            {mannerDistance && (
              <View style={styles.pfCard}>
                <MannerDistanceDisplay currentDistance={mannerDistance.currentDistance} animated />
              </View>
            )}
            <TouchableOpacity
              style={[styles.pfCard, styles.pfTypeRow]}
              activeOpacity={0.85}
              onPress={() => navigation.navigate('RunningType', { type: runningType, nickname: profile?.displayName || '' })}
              accessibilityRole="button"
            >
              <RunningTypeIcon type={runningType} size={48} />
              <View style={styles.pfTypeText}>
                <Text style={styles.pfTypeLabel}>러닝 성향</Text>
                <Text style={styles.pfTypeName}>{getRunningType(runningType)?.name || '아직 알아가는 중'}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.TEXT_SECONDARY} />
            </TouchableOpacity>
            <PreferenceCard runningProfile={profile?.runningProfile} onEdit={handleEdit} highlightAll />
          </View>
        )}

        {/* 커뮤니티 활동 탭 */}
        {activeTab === 'community' && (
          <View style={styles.pfTabContent}>
            <MannerScoreCard score={activity.mannerScore} count={activity.mannerScoreCount} />
            <ActivityStatsRow stats={activity} />
            <TagBarsCard title="좋았던 점" tags={activity.tags} emptyText="아직 받은 태그가 없어요" />
            {/* 아래 두 카드는 다른 사람의 프로필 화면에는 나오지 않는다 */}
            {activity.negativeTags && activity.negativeTags.length > 0 && (
              <TagBarsCard title="아쉬웠던 점" note="나만 볼 수 있어요" tone="warning" tags={activity.negativeTags} />
            )}
            {activity.specialSituations && activity.specialSituations.length > 0 && (
              <TagBarsCard title="특별 상황" note="나만 볼 수 있어요" tone="warning" tags={activity.specialSituations} />
            )}
          </View>
        )}

        {/* 소셜 계정 입력 모달 */}
        <Modal visible={socialModalVisible} animationType="fade" transparent>
          <View style={styles.modalOverlay}>
            <View style={styles.modalBackdrop} />
            <View style={styles.socialModalContent}>
              <Text style={styles.socialModalTitle}>인스타 계정 입력</Text>

              <View style={styles.socialInputRow}>
                <Ionicons name="logo-instagram" size={16} color={colors.TEXT_SECONDARY} style={styles.socialInputPrefixIcon} />
                <TextInput
                  style={styles.socialInput}
                  placeholder="instagram_id"
                  placeholderTextColor={colors.TEXT_SECONDARY}
                  value={socialAccountInput}
                  onChangeText={setSocialAccountInput}
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={30}
                />
              </View>

              <View style={styles.modalBottomNavigator}>
                <TouchableOpacity
                  style={styles.modalCancelButton}
                  onPress={() => setSocialModalVisible(false)}
                  disabled={isSavingSocialAccount}
                >
                  <Text style={styles.modalCancelButtonText}>취소</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.modalSaveButton}
                  onPress={handleSaveSocialAccount}
                  disabled={isSavingSocialAccount}
                >
                  <Text style={styles.modalSaveButtonText}>
                    {isSavingSocialAccount ? '저장 중...' : '저장'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        {/* 프로필 수정 모달 */}
        <Modal visible={editModalVisible} animationType="none" transparent>
          <View style={styles.modalOverlay}>
            <Animated.View
              style={[
                styles.modalBackdrop,
                {
                  opacity: editModalBackdropOpacity,
                },
              ]}
            />
            <View style={styles.modalContent}>
              {/* 모달 헤더 */}
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>프로필 수정</Text>
              </View>
              <ScrollView
                style={{ 
                  flexGrow: 1,
                  marginRight: -20,
                  paddingRight: 20,
                }}
                contentContainerStyle={{ 
                  paddingBottom: 40, 
                  minHeight: '100%',
                  paddingHorizontal: 0,
                }}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={true}
                indicatorStyle="white"
              >
                <View style={styles.pfEditSection}>
                  <View style={styles.pfEditLabelRow}>
                    <Text style={styles.pfEditTitle}>한 줄 소개</Text>
                    <Text style={styles.pfEditHint}>{(editData.bio || '').length}/30</Text>
                  </View>
                  <TextInput
                    style={styles.pfEditInput}
                    value={editData.bio}
                    onChangeText={text => setEditData(d => ({ ...d, bio: text }))}
                    placeholder="예: 주말 아침 반포에서 달려요"
                    placeholderTextColor={colors.TEXT_SECONDARY}
                    maxLength={30}
                    returnKeyType="done"
                  />
                  {!!lockedInfo && (
                    <View style={styles.pfEditLockedRow}>
                      <Ionicons name="lock-closed-outline" size={14} color={colors.TEXT_SECONDARY} />
                      <Text style={styles.pfEditHint}>{lockedInfo} · 바꿀 수 없는 정보예요</Text>
                    </View>
                  )}
                </View>

                <View style={styles.pfEditSection}>
                  <PreferenceChipGroup
                    title="러닝 레벨"
                    options={RUNNING_LEVELS}
                    selected={[editData.runningProfile?.level]}
                    onToggle={levelId => setEditData(d => ({ ...d, runningProfile: { ...d.runningProfile, level: levelId, pace: (RUNNING_LEVELS.find(l => l.id === levelId)?.pace || '') } }))}
                    getSub={level => level.pace.replace(' 페이스', '')}
                    columns={3}
                  />
                </View>

                <View style={styles.pfEditSection}>
                  <PreferenceChipGroup
                    title="주로 달리는 곳"
                    subtitle="한강공원"
                    options={HAN_RIVER_PARKS}
                    selected={editData.runningProfile?.preferredCourses || []}
                    onToggle={id => toggleEditPreference('preferredCourses', id)}
                    getLabel={park => park.name.replace('한강공원', '')}
                  />
                  <View style={styles.pfEditGap} />
                  <PreferenceChipGroup
                    subtitle="하천"
                    options={RIVER_SIDES}
                    selected={editData.runningProfile?.preferredCourses || []}
                    onToggle={id => toggleEditPreference('preferredCourses', id)}
                    getLabel={river => river.name}
                  />
                </View>

                <View style={styles.pfEditSection}>
                  <PreferenceChipGroup
                    title="달리는 시간"
                    options={TIME_OPTIONS}
                    selected={editData.runningProfile?.preferredTimes || []}
                    onToggle={id => toggleEditPreference('preferredTimes', id)}
                    columns={4}
                  />
                </View>

                <View style={styles.pfEditSection}>
                  <PreferenceChipGroup
                    title="러닝 스타일"
                    options={RUNNING_STYLE_OPTIONS}
                    selected={editData.runningProfile?.runningStyles || []}
                    onToggle={id => toggleEditPreference('runningStyles', id)}
                  />
                </View>

                <View style={styles.pfEditSection}>
                  <PreferenceChipGroup
                    title="좋아하는 계절"
                    options={SEASON_OPTIONS}
                    selected={editData.runningProfile?.favoriteSeasons || []}
                    onToggle={id => toggleEditPreference('favoriteSeasons', id)}
                    columns={4}
                  />
                </View>

                <View style={styles.pfEditSection}>
                  <PreferenceChipGroup
                    title="지금 목표"
                    options={GOAL_OPTIONS}
                    selected={editData.runningProfile?.currentGoals || []}
                    onToggle={id => toggleEditPreference('currentGoals', id)}
                  />
                </View>

              </ScrollView>
              
              {/* 하단 네비게이터 */}
              <View style={styles.modalBottomNavigator}>
                <TouchableOpacity 
                  style={styles.modalCancelButton}
                  onPress={() => setEditModalVisible(false)}
                >
                  <Text style={styles.modalCancelButtonText}>취소</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={styles.modalSaveButton}
                  onPress={handleSave}
                >
                  <Text style={styles.modalSaveButtonText}>저장</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </ScrollView>
      {/* 설정 모달 */}
      <Modal visible={settingsVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>설정</Text>
            <View style={styles.settingRow}>
              <Text style={styles.settingLabel}>알림</Text>
              <Switch value={settings.notifications} onValueChange={v => setSettings(s => ({ ...s, notifications: v }))} />
            </View>
            <View style={styles.settingRow}>
              <Text style={styles.settingLabel}>진동</Text>
              <Switch value={settings.vibration} onValueChange={v => setSettings(s => ({ ...s, vibration: v }))} />
            </View>
            <View style={styles.settingRow}>
              <Text style={styles.settingLabel}>다크모드</Text>
              <Switch value={settings.darkMode} onValueChange={v => setSettings(s => ({ ...s, darkMode: v }))} />
            </View>
            <View style={styles.settingRow}>
              <Text style={styles.settingLabel}>계정 이메일</Text>
              <Text style={styles.settingValue}>{settings.accountEmail}</Text>
            </View>
            <TouchableOpacity style={styles.cancelButton} onPress={() => setSettingsVisible(false)}>
              <Text style={styles.cancelButtonText}>닫기</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const createStyles = (colors) => StyleSheet.create({
  // 프로필 탭 (pf*) — 스펙: design/profile-redesign/README.md
  pfHeader: {
    paddingHorizontal: 20,
    paddingTop: 14,
    gap: 16,
  },
  pfHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  pfAvatarWrap: {
    width: 76,
    height: 76,
  },
  pfAvatar: {
    width: 76,
    height: 76,
    borderRadius: 38,
  },
  pfAvatarPlaceholder: {
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: colors.SURFACE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pfAvatarBadge: {
    position: 'absolute',
    right: -6,
    bottom: -6,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.BACKGROUND,
    backgroundColor: colors.PRIMARY,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pfHeaderText: {
    flex: 1,
  },
  pfNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pfName: {
    flexShrink: 1,
    fontSize: 22,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  pfLevelBadge: {
    borderWidth: 1,
    borderColor: colors.PRIMARY,
    backgroundColor: colors.PRIMARY + '22',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pfLevelBadgeText: {
    fontSize: 12,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  pfMeta: {
    marginTop: 4,
    fontSize: 14,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  pfBio: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 21,
    color: colors.TEXT_SECONDARY_STRONG,
    fontFamily: 'Pretendard-Regular',
  },
  pfBioEmpty: {
    color: colors.TEXT_SECONDARY,
  },
  pfActionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  pfOutlineButton: {
    height: 44,
    maxWidth: '55%',
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: colors.SURFACE,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  pfOutlineButtonGrow: {
    flex: 1,
    maxWidth: undefined,
  },
  pfOutlineButtonText: {
    flexShrink: 1,
    fontSize: 15,
    color: colors.TEXT,
    fontFamily: 'Pretendard-SemiBold',
  },
  pfTabs: {
    flexDirection: 'row',
    marginTop: 20,
    borderBottomWidth: 1,
    borderBottomColor: colors.BORDER,
  },
  pfTab: {
    flex: 1,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  pfTabOn: {
    borderBottomColor: colors.TEXT,
  },
  pfTabText: {
    fontSize: 16,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  pfTabTextOn: {
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  pfTabContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    gap: 12,
  },
  pfCard: {
    borderWidth: 1,
    borderColor: colors.BORDER,
    borderRadius: 16,
    backgroundColor: colors.SURFACE,
    padding: 18,
  },
  pfTypeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  pfTypeText: {
    flex: 1,
    gap: 2,
  },
  pfTypeLabel: {
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
  },
  pfTypeName: {
    fontSize: 17,
    fontFamily: 'Pretendard-Bold',
    color: colors.TEXT,
  },
  // 프로필 수정
  pfEditSection: {
    marginBottom: 26,
  },
  pfEditGap: {
    height: 16,
  },
  pfEditLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 10,
  },
  pfEditTitle: {
    fontSize: 15,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  pfEditHint: {
    flexShrink: 1,
    fontSize: 13,
    lineHeight: 18,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  pfEditInput: {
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
  pfEditLockedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },

  container: {
    flex: 1,
    backgroundColor: colors.BACKGROUND,
  },
  scrollView: {
    flex: 1,
  },

  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.BACKGROUND,
  },
  loadingText: {
    color: colors.TEXT,
    fontSize: 16,
    marginTop: 16,
    fontFamily: 'Pretendard-Regular',
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  settingLabel: {
    color: colors.TEXT,
    fontSize: 16,
    fontWeight: '600',
    fontFamily: 'Pretendard-SemiBold',
  },
  settingValue: {
    color: colors.PRIMARY,
    fontSize: 15,
    fontWeight: '500',
    fontFamily: 'Pretendard-Medium',
  },

  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  modalContent: {
    backgroundColor: colors.CARD,
    borderRadius: 16,
    padding: 20,
    width: '90%',
    minHeight: 400,
    maxHeight: '90%',
    height: '80%',
    alignSelf: 'center',
    overflow: 'hidden',
  },
  socialModalContent: {
    backgroundColor: colors.CARD,
    borderRadius: 16,
    padding: 20,
    width: '90%',
    alignSelf: 'center',
  },
  socialModalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
    marginBottom: 14,
    textAlign: 'center',
  },
  socialInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.BACKGROUND,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.SURFACE,
    paddingHorizontal: 12,
    marginBottom: 16,
  },
  socialInputPrefixIcon: {
    marginRight: 8,
  },
  socialInput: {
    flex: 1,
    color: colors.TEXT,
    paddingVertical: 12,
    fontSize: 16,
    fontFamily: 'Pretendard-Regular',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
    position: 'relative',
    height: 50,
    borderBottomWidth: 1,
    borderBottomColor: colors.SURFACE,
  },
  modalBottomNavigator: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 8,
    borderTopWidth: 1,
    borderTopColor: colors.SURFACE,
    backgroundColor: colors.CARD,
  },
  modalCancelButton: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: colors.SURFACE,
    marginRight: 8,
    alignItems: 'center',
  },
  modalCancelButtonText: {
    color: colors.TEXT_SECONDARY,
    fontSize: 16,
    fontWeight: '500',
    fontFamily: 'Pretendard-Medium',
  },
  modalSaveButton: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: colors.PRIMARY,
    marginLeft: 8,
    alignItems: 'center',
  },
  modalSaveButtonText: {
    color: '#000',
    fontSize: 16,
    fontWeight: 'bold',
    fontFamily: 'Pretendard-Bold',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.PRIMARY,
    textAlign: 'center',
    flex: 1,
    fontFamily: 'Pretendard-Bold',
  },
  cancelButton: {
    backgroundColor: colors.SURFACE,
    borderRadius: 8,
    padding: 12,
    alignItems: 'center',
  },
  cancelButtonText: {
    color: colors.TEXT_SECONDARY,
    fontSize: 15,
    fontFamily: 'Pretendard-Regular',
  },
});

export default ProfileScreen; 