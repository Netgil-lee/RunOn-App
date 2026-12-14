import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Image,
  StyleSheet,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import evaluationService from '../services/evaluationService';
import mannerDistanceService from '../services/mannerDistanceService';
import MannerDistanceDisplay from '../components/MannerDistanceDisplay';
import { PreferenceCard, ActivityStatsRow, TagBarsCard } from '../components/profile/ProfileSections';
import RunningTypeIcon from '../components/RunningTypeIcon';
import { buildProfileMeta } from '../utils/profileView';
import blacklistService from '../services/blacklistService';
import firestoreService from '../services/firestoreService';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';

const ParticipantScreen = ({ route, navigation }) => {
  const { participant } = route.params;
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { user } = useAuth();
  
  const [communityStats, setCommunityStats] = useState({
    totalParticipated: 0,
    thisMonth: 0,
    hostedEvents: 0,
    mannerScore: 5.0, // 초기값 5.0
    tags: [],
  });
  const [mannerDistance, setMannerDistance] = useState(null);
  const [isBlocking, setIsBlocking] = useState(false);
  const [participantInstagramId, setParticipantInstagramId] = useState(participant?.instagramId || '');
  const [runningType, setRunningType] = useState(participant?.runningType || null);
  // 내 러닝 취향: 상대와 같은 항목을 표시하는 데 쓴다
  const [myRunningProfile, setMyRunningProfile] = useState(null);

  useEffect(() => {
    if (!user?.uid || user.uid === participant?.id) return;

    firestoreService
      .getUserProfile(user.uid)
      .then((myProfile) => setMyRunningProfile(myProfile?.profile || null))
      .catch((error) => console.error('내 러닝 취향 로딩 오류:', error));
  }, [user?.uid, participant?.id]);

  const getLevelInfo = (level) => {
    const levelMap = {
      '초급': { title: '초급', subtitle: '러닝 입문자' },
      '중급': { title: '중급', subtitle: '러닝 중급자' },
      '고급': { title: '고급', subtitle: '러닝 고급자' },
    };
    return levelMap[level] || { title: '미설정', subtitle: '레벨 미설정' };
  };

  // 사용자 차단 함수
  const handleBlockUser = () => {
    if (!user || !participant) {
      Alert.alert('오류', '사용자 정보를 찾을 수 없습니다.');
      return;
    }

    // 자기 자신을 차단하려는 경우
    if (user.uid === participant.id) {
      Alert.alert('오류', '자기 자신을 차단할 수 없습니다.');
      return;
    }

    Alert.alert(
      '사용자 차단',
      `"${participant.name}"님을 차단하시겠습니까?\n\n차단된 사용자는 최대 3명까지 가능합니다.`,
      [
        {
          text: '취소',
          style: 'cancel'
        },
        {
          text: '차단',
          style: 'destructive',
          onPress: async () => {
            try {
              setIsBlocking(true);
              
              await blacklistService.blockUser(
                user.uid,
                participant.id,
                participant.name,
                participant.profileImage
              );
              
              Alert.alert(
                '차단 완료',
                `"${participant.name}"님을 차단했습니다.`,
                [
                  {
                    text: '확인',
                    onPress: () => navigation.goBack()
                  }
                ]
              );
            } catch (error) {
              console.error('사용자 차단 실패:', error);
              Alert.alert('차단 실패', error.message || '사용자 차단 중 오류가 발생했습니다.');
            } finally {
              setIsBlocking(false);
            }
          }
        }
      ]
    );
  };

  // 참여자의 커뮤니티 통계 가져오기
  useEffect(() => {
    const fetchCommunityStats = async () => {
      if (!participant?.id) return;
      
      try {
        const stats = await evaluationService.getUserCommunityStats(participant.id);
        
        
        // 긍정적 태그를 형식에 맞게 변환
        const formattedTags = Object.entries(stats.receivedTags || {})
          .map(([tag, count]) => `[${count} #${tag}]`)
          .sort((a, b) => {
            const countA = parseInt(a.match(/\[(\d+)/)[1]);
            const countB = parseInt(b.match(/\[(\d+)/)[1]);
            return countB - countA; // 내림차순 정렬
          });

        // 부정적 태그를 형식에 맞게 변환
        const formattedNegativeTags = Object.entries(stats.receivedNegativeTags || {})
          .map(([tag, count]) => `[${count} #${tag}]`)
          .sort((a, b) => {
            const countA = parseInt(a.match(/\[(\d+)/)[1]);
            const countB = parseInt(b.match(/\[(\d+)/)[1]);
            return countB - countA; // 내림차순 정렬
          });

        // 특별상황을 형식에 맞게 변환
        const formattedSpecialSituations = Object.entries(stats.receivedSpecialSituations || {})
          .map(([situation, count]) => `[${count} #${situation}]`)
          .sort((a, b) => {
            const countA = parseInt(a.match(/\[(\d+)/)[1]);
            const countB = parseInt(b.match(/\[(\d+)/)[1]);
            return countB - countA; // 내림차순 정렬
          });

        setCommunityStats({
          totalParticipated: stats.totalParticipated || 0,
          thisMonth: stats.thisMonthParticipated || 0,
          hostedEvents: stats.hostedEvents || 0,
          mannerScore: stats.averageMannerScore || 5.0, // 기본값 5.0
          tags: formattedTags,
          negativeTags: formattedNegativeTags,
          specialSituations: formattedSpecialSituations,
        });

        // 매너거리 데이터 가져오기
        try {
          const distanceData = await mannerDistanceService.getUserMannerDistance(participant.id);
          if (distanceData) {
            setMannerDistance(distanceData);
          } else {
            // 매너거리 데이터가 없으면 마이그레이션 시도
            const migratedData = await mannerDistanceService.migrateUserToMannerDistance(participant.id);
            if (migratedData) {
              setMannerDistance(migratedData);
            }
          }
        } catch (error) {
          console.error('매너거리 데이터 로딩 오류:', error);
        }
      } catch (error) {
        console.error('커뮤니티 통계 로딩 오류:', error);
      }
    };

    fetchCommunityStats();
  }, [participant?.id]);

  useEffect(() => {
    const fetchParticipantInstagram = async () => {
      if (!participant?.id) return;

      try {
        const participantProfile = await firestoreService.getUserProfile(participant.id);
        const instagramId = participantProfile?.profile?.instagramId || participantProfile?.instagramId || '';
        setParticipantInstagramId(instagramId);
        setRunningType(participantProfile?.runningType || null);
      } catch (error) {
        console.error('참여자 인스타 계정 로딩 오류:', error);
      }
    };

    if (participant?.instagramId) {
      setParticipantInstagramId(participant.instagramId);
    }

    fetchParticipantInstagram();
  }, [participant?.id, participant?.instagramId]);

  const handleCopyInstagramId = async () => {
    const normalizedInstagramId = String(participantInstagramId || '').replace(/^@+/, '').trim();
    if (!normalizedInstagramId) return;

    try {
      const setStringAsync =
        Clipboard?.setStringAsync ||
        Clipboard?.setString;

      if (typeof setStringAsync !== 'function') {
        throw new Error('Clipboard module unavailable');
      }

      await setStringAsync(normalizedInstagramId);
      Alert.alert('복사 완료', '인스타 계정이 복사되었습니다.');
    } catch (error) {
      console.error('인스타 계정 복사 실패:', error);
      Alert.alert('복사 실패', '인스타 계정을 복사하지 못했습니다. 다시 시도해주세요.');
    }
  };

  const instagramId = String(participantInstagramId || '').replace(/^@+/, '').trim();
  const hasProfileImage =
    !!participant?.profileImage &&
    participant.profileImage.trim() !== '' &&
    !participant.profileImage.startsWith('file://'); // 올라가지 않은 로컬 파일은 다른 기기에서 열 수 없다
  const profileMeta = buildProfileMeta({
    gender: participant?.gender,
    age: participant?.age,
    joined: participant?.joinDate instanceof Date
      ? participant.joinDate.toLocaleDateString('ko-KR')
      : participant?.joinDate,
  });

  // 스펙: design/profile-redesign/README.md
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="뒤로"
        >
          <Ionicons name="chevron-back" size={24} color={colors.TEXT} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>프로필</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.profileRow}>
          {hasProfileImage ? (
            <Image source={{ uri: participant.profileImage }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.avatarPlaceholder]}>
              <Ionicons name="person" size={36} color={colors.TEXT_SECONDARY} />
            </View>
          )}
          <View style={styles.profileText}>
            <View style={styles.nameRow}>
              <Text style={styles.profileName} numberOfLines={1}>{participant?.name}</Text>
              <RunningTypeIcon type={runningType} size={24} />
              <View style={styles.levelBadge}>
                <Text style={styles.levelText}>{getLevelInfo(participant?.level).title}</Text>
              </View>
            </View>
            {!!profileMeta && <Text style={styles.profileMeta}>{profileMeta}</Text>}
            {!!participant?.bio && <Text style={styles.bio}>{participant.bio}</Text>}
          </View>
        </View>

        {!!instagramId && (
          <TouchableOpacity
            style={styles.instagramButton}
            onPress={handleCopyInstagramId}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`인스타그램 계정 ${instagramId} 복사`}
          >
            <Ionicons name="logo-instagram" size={18} color={colors.TEXT} />
            <Text style={styles.instagramText} numberOfLines={1}>{instagramId}</Text>
            <Text style={styles.instagramHint}>· 눌러서 복사</Text>
          </TouchableOpacity>
        )}

        <ActivityStatsRow stats={communityStats} showManner />

        <PreferenceCard runningProfile={participant?.runningProfile} compareWith={myRunningProfile} />

        {mannerDistance && (
          <View style={styles.card}>
            <MannerDistanceDisplay currentDistance={mannerDistance.currentDistance} animated />
          </View>
        )}

        <TagBarsCard
          title="좋았던 점"
          note="함께 달린 러너들의 평가"
          tags={communityStats.tags}
          emptyText="아직 받은 태그가 없어요"
        />

        {user && participant && user.uid !== participant.id && (
          <TouchableOpacity
            style={styles.blockButton}
            onPress={handleBlockUser}
            disabled={isBlocking}
            accessibilityRole="button"
          >
            <Text style={[styles.blockButtonText, isBlocking && styles.blockButtonTextDisabled]}>
              {isBlocking ? '차단 중...' : '이 사용자 차단'}
            </Text>
          </TouchableOpacity>
        )}
      </ScrollView>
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
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  headerSpacer: {
    width: 44,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 12,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingBottom: 4,
  },
  avatar: {
    width: 76,
    height: 76,
    borderRadius: 38,
  },
  avatarPlaceholder: {
    borderWidth: 1,
    borderColor: colors.BORDER,
    backgroundColor: colors.SURFACE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileText: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  profileName: {
    flexShrink: 1,
    fontSize: 22,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  levelBadge: {
    borderWidth: 1,
    borderColor: colors.PRIMARY,
    backgroundColor: colors.PRIMARY + '22',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  levelText: {
    fontSize: 12,
    color: colors.TEXT,
    fontFamily: 'Pretendard-Bold',
  },
  profileMeta: {
    marginTop: 4,
    fontSize: 14,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  bio: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 21,
    color: colors.TEXT_SECONDARY_STRONG,
    fontFamily: 'Pretendard-Regular',
  },
  instagramButton: {
    height: 44,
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
  instagramText: {
    flexShrink: 1,
    fontSize: 15,
    color: colors.TEXT,
    fontFamily: 'Pretendard-SemiBold',
  },
  instagramHint: {
    fontSize: 13,
    color: colors.TEXT_SECONDARY,
    fontFamily: 'Pretendard-Regular',
  },
  card: {
    borderWidth: 1,
    borderColor: colors.BORDER,
    borderRadius: 16,
    backgroundColor: colors.SURFACE,
    padding: 18,
  },
  blockButton: {
    alignSelf: 'center',
    minHeight: 44,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  blockButtonText: {
    fontSize: 15,
    color: colors.ERROR,
    fontFamily: 'Pretendard-SemiBold',
  },
  blockButtonTextDisabled: {
    color: colors.TEXT_SECONDARY,
  },
});

export default ParticipantScreen;
