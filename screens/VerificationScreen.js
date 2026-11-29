import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../contexts/AuthContext';
import { useNetwork } from '../contexts/NetworkContext';
import { getFirestore, doc, setDoc, getDoc, serverTimestamp } from 'firebase/firestore';
import { FirebaseRecaptchaVerifierModal } from 'expo-firebase-recaptcha';
import firebaseService from '../config/firebase';


const VerificationScreen = ({ navigation, route }) => {
  const { phoneNumber, isLogin = false } = route.params;
  const [code, setCode] = useState('');
  const [timer, setTimer] = useState(180); // 3분 타이머
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [canResend, setCanResend] = useState(false);
  const [recaptchaReady, setRecaptchaReady] = useState(false);
  const [recaptchaLoading, setRecaptchaLoading] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const { verifyPhoneCode, sendPhoneVerification, confirmationResult, setConfirmationResult, loginAsDemo } = useAuth();
  const { isOnline } = useNetwork();
  const recaptchaVerifierRef = useRef(null);

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    StatusBar.setTranslucent(false);
    StatusBar.setBackgroundColor('#000000');
    return () => {
      StatusBar.setTranslucent(true);
      StatusBar.setBackgroundColor('transparent');
    };
  }, []);

  // reCAPTCHA 초기화는 onLoad 콜백에서 처리

  // 타이머 효과
  useEffect(() => {
    const interval = setInterval(() => {
      setTimer((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          setCanResend(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  // 시간 포맷팅 (02:59)
  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // 휴대폰번호 마스킹 (010-****-5678)
  const maskPhoneNumber = (phone) => {
    const parts = phone.split('-');
    if (parts.length === 3) {
      return `${parts[0]}-****-${parts[2]}`;
    }
    return phone;
  };

  // 6자리 통합 입력 처리
  const handleCodeInput = (value) => {
    // 숫자만 입력 가능
    const numericValue = value.replace(/[^0-9]/g, '');
    
    // 최대 6자리까지만 입력
    if (numericValue.length <= 6) {
      setCode(numericValue);
      setError(''); // 입력 시 에러 메시지 클리어
    }
  };

  // 인증번호 확인
  const handleVerifyCode = async () => {
    if (!isOnline) {
      Alert.alert('오프라인 상태', '인터넷 연결을 확인해주세요.');
      return;
    }

    if (!confirmationResult) {
      setError('인증 세션이 만료되었습니다. 다시 시도해주세요.');
      return;
    }

    if (code.length !== 6) {
      setError('6자리 인증번호를 모두 입력해주세요.');
      return;
    }

    // 데모모드 체크: 010-0000-0000 번호와 123456 인증번호 조합
    if (phoneNumber === '010-0000-0000' && code === '123456') {
      try {
        setIsLoading(true);
        setError('');
        // 데모모드: AuthContext의 loginAsDemo 함수 호출
        await loginAsDemo();
        setIsLoading(false);
        // user 상태가 설정되면 AppNavigator가 자동으로 홈 화면으로 이동시킴
        return;
      } catch (error) {
        setIsLoading(false);
        setError('데모모드 인증 중 오류가 발생했습니다.');
        return;
      }
    }

    try {
      setIsLoading(true);
      setError('');

      const user = await verifyPhoneCode(confirmationResult, code);

      
      // 🚀 실제 Firebase 사용자 처리
      if (isLogin) {
        // 로그인 모드: 온보딩 상태 확인 후 적절한 안내
        
        // 온보딩 상태 확인을 위해 Firestore에서 사용자 데이터 조회
        const db = getFirestore();
        const userDoc = await getDoc(doc(db, 'users', user.uid));
        
        if (userDoc.exists()) {
          const userData = userDoc.data();
          const isOnboardingCompleted = userData.onboardingCompleted || false;
          
          if (!isOnboardingCompleted) {
            // 온보딩 미완료 사용자: 알럿 표시 후 온보딩으로 이동
            Alert.alert(
              '프로필 설정 필요',
              '프로필을 설정하지 않았습니다.\n프로필 설정 단계로 이동합니다.',
              [
                {
                  text: '확인',
                  onPress: () => {
                    // AuthContext의 상태 변경으로 AppNavigator가 온보딩 화면으로 전환
                  }
                }
              ]
            );
          } else {
            // 온보딩 완료 사용자: 정상적으로 메인 화면으로 이동
          }
        } else {
          // 사용자 문서가 없는 경우 (이상한 상황)
          Alert.alert(
            '오류',
            '사용자 정보를 찾을 수 없습니다. 다시 시도해주세요.',
            [{ text: '확인' }]
          );
        }
        
        // AuthContext의 상태 변경으로 AppNavigator가 자동으로 적절한 화면으로 전환
      } else {
        // 회원가입 모드: Firestore에 사용자 기본 정보 저장 후 온보딩으로 이동
        
        // 한국 전화번호를 국제 형식으로 변환 (010-1234-5678 → +821012345678)
        const cleanNumber = phoneNumber.replace(/[^\d]/g, '');
        const fullPhoneNumber = `+82${cleanNumber}`;
        
        const db = getFirestore();
        await setDoc(doc(db, 'users', user.uid), {
          phoneNumber: fullPhoneNumber, // 국제 형식으로 저장
          uid: user.uid,
          createdAt: serverTimestamp(),
          onboardingCompleted: false, // 새 사용자는 온보딩 미완료
          communityStats: {
            totalParticipated: 0,
            thisMonthParticipated: 0,
            hostedEvents: 0,
            averageMannerScore: 5.0,
            mannerScoreCount: 0,
            receivedTags: {}
          }
        });

        // AuthContext의 상태 변경으로 AppNavigator가 자동으로 온보딩 화면으로 전환
      }

    } catch (error) {
      setError(error.message || '인증번호가 올바르지 않습니다. 다시 확인해주세요.');
    } finally {
      setIsLoading(false);
    }
  };

  // 인증번호 재전송 (Firebase Phone Auth)
  const handleResendCode = async () => {
    if (!canResend) return;

    try {
      setIsLoading(true);
      setRecaptchaLoading(true);
      setError('');
      setCanResend(false);
      setTimer(180); // 타이머 재시작

      // reCAPTCHA 준비 상태 확인
      if (!recaptchaReady) {
        throw new Error('보안 인증이 준비되지 않았습니다. 잠시 후 다시 시도해주세요.');
      }

      // reCAPTCHA 모달 확인
      if (!recaptchaVerifierRef.current) {
        throw new Error('보안 인증 모달을 찾을 수 없습니다. 앱을 재시작해주세요.');
      }

      console.log('🔐 reCAPTCHA 재전송 검증 시작...');

      // Firebase Phone Auth를 통한 재전송
      console.log('📱 인증번호 재전송 시작...');
      const newConfirmationResult = await sendPhoneVerification(phoneNumber, recaptchaVerifierRef.current);
      console.log('✅ 인증번호 재전송 성공');
      
      // 새로운 confirmationResult로 전역 상태 업데이트
      setConfirmationResult(newConfirmationResult);
      setRetryCount(0); // 성공 시 재시도 카운트 리셋
      
      Alert.alert('재전송 완료', '새로운 인증번호가 발송되었습니다.');
    } catch (error) {
      console.error('❌ 재전송 오류 상세:', {
        code: error.code,
        message: error.message,
        stack: error.stack
      });

      setIsLoading(false);
      setRecaptchaLoading(false);
      
      // 구체적인 오류 메시지 제공
      let errorMessage = '인증번호 재전송에 실패했습니다.';
      if (error.message.includes('recaptcha') || error.message.includes('보안 인증')) {
        errorMessage = '보안 인증에 실패했습니다. 다시 시도해주세요.';
      } else if (error.message.includes('network') || error.message.includes('네트워크')) {
        errorMessage = '네트워크 연결을 확인해주세요.';
      } else if (error.message.includes('phone') || error.message.includes('휴대폰')) {
        errorMessage = '휴대폰번호를 확인해주세요.';
      }
      
      setError(errorMessage);
      setCanResend(true);
    } finally {
      setIsLoading(false);
      setRecaptchaLoading(false);
    }
  };

  const isVerifyButtonDisabled = code.length !== 6 || isLoading;

  // 6자리를 모두 입력하면 바로 확인한다 (틀리면 고쳐 쓸 때 다시 확인)
  useEffect(() => {
    if (code.length === 6 && !isLoading) {
      handleVerifyCode();
    }
  }, [code]);

  return (
    <SafeAreaView style={styles.container}>
      <FirebaseRecaptchaVerifierModal
        ref={recaptchaVerifierRef}
        firebaseConfig={firebaseService.getApp().options}
        attemptInvisibleVerification={true}
        androidHardwareAccelerationDisabled={true}
        androidLayerType="software"
        onLoad={() => {
          console.log('✅ reCAPTCHA 모달 로드 완료 (Verification)');
          setRecaptchaReady(true);
        }}
        onError={(error) => {
          console.error('❌ reCAPTCHA 모달 오류 (Verification):', error);
          setRecaptchaReady(false);
        }}
      />
      <KeyboardAvoidingView 
        style={styles.keyboardAvoidingView}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          disabled={isLoading}
          accessibilityRole="button"
          accessibilityLabel="휴대폰 번호 다시 입력"
        >
          <Ionicons name="chevron-back" size={24} color="#fff" />
        </TouchableOpacity>

        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.title}>인증번호 6자리를{'\n'}입력해 주세요</Text>
          <Text style={styles.subtitle}>{maskPhoneNumber(phoneNumber)}로 보냈어요.</Text>

          {/* 6칸 표시 + 그 위를 덮는 입력칸 하나 (붙여넣기·문자 자동 입력이 그대로 동작) */}
          <View style={styles.codeRow}>
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <View
                key={index}
                style={[
                  styles.codeBox,
                  index === code.length && styles.codeBoxActive,
                  !!error && styles.codeBoxError,
                ]}
              >
                <Text style={styles.codeDigit}>{code[index] || ''}</Text>
              </View>
            ))}
            <TextInput
              style={styles.codeHiddenInput}
              value={code}
              onChangeText={handleCodeInput}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="sms-otp"
              maxLength={6}
              editable={!isLoading}
              autoFocus
              caretHidden
              underlineColorAndroid="transparent"
              selectionColor="transparent"
              accessibilityLabel="인증번호 6자리"
            />
          </View>

          {error ? (
            <Text style={styles.errorText}>{error}</Text>
          ) : null}

          <View style={styles.timerRow}>
            <Text style={styles.timerLabel}>
              남은 시간 <Text style={styles.timerText}>{formatTime(timer)}</Text>
            </Text>
            <TouchableOpacity
              style={[styles.resendButton, canResend && styles.resendButtonActive]}
              onPress={handleResendCode}
              disabled={!canResend || isLoading}
              accessibilityRole="button"
            >
              <Text style={[styles.resendText, canResend && styles.resendTextActive]}>다시 받기</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.hintText}>
            6자리를 모두 입력하면 바로 확인해요. 문자가 오지 않으면 시간이 끝난 뒤 다시 받을 수 있어요.
          </Text>

          <TouchableOpacity
            style={[styles.verifyButton, isVerifyButtonDisabled && styles.disabledButton]}
            onPress={handleVerifyCode}
            disabled={isVerifyButtonDisabled}
            accessibilityRole="button"
          >
            {isLoading ? (
              <ActivityIndicator color="#04342C" />
            ) : (
              <Text style={styles.verifyButtonText}>확인</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.changeButton}
            onPress={() => navigation.goBack()}
            disabled={isLoading}
            accessibilityRole="button"
          >
            <Text style={styles.changeText}>
              번호를 잘못 입력했나요? <Text style={styles.changeTextLink}>휴대폰 번호 변경</Text>
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

// 로그인 화면과 같이 로그인 전 화면은 항상 다크 색을 쓴다
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000', // Android: 상태바(검정)와 같은 색
  },
  keyboardAvoidingView: {
    flex: 1,
  },
  backButton: {
    width: 44,
    height: 44,
    marginLeft: 8,
    marginTop: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 24,
  },
  title: {
    fontSize: 26,
    lineHeight: 34,
    color: '#fff',
    fontFamily: 'Pretendard-Bold',
  },
  subtitle: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 22,
    color: '#9A9AA0',
    fontFamily: 'Pretendard-Regular',
  },
  codeRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 28,
  },
  codeBox: {
    flex: 1,
    height: 60,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#2C313A',
    backgroundColor: '#20242B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeBoxActive: {
    borderWidth: 2,
    borderColor: '#3AF8FF',
  },
  codeBoxError: {
    borderColor: '#FF4D4F',
  },
  codeDigit: {
    fontSize: 26,
    color: '#fff',
    fontFamily: 'Pretendard-Bold',
  },
  // 투명도 0인 뷰는 iOS에서 터치를 받지 못하므로 글자만 투명하게 한다
  codeHiddenInput: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    color: 'transparent',
    backgroundColor: 'transparent',
  },
  errorText: {
    marginTop: 12,
    color: '#FF4D4F',
    fontSize: 14,
    fontFamily: 'Pretendard-Regular',
  },
  timerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 24,
  },
  timerLabel: {
    fontSize: 15,
    color: '#D8D8DD',
    fontFamily: 'Pretendard-Regular',
  },
  timerText: {
    color: '#fff',
    fontFamily: 'Pretendard-SemiBold',
  },
  resendButton: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#2C313A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resendButtonActive: {
    borderColor: '#3AF8FF',
  },
  resendText: {
    color: '#9A9AA0',
    fontSize: 14,
    fontFamily: 'Pretendard-SemiBold',
  },
  resendTextActive: {
    color: '#3AF8FF',
  },
  hintText: {
    marginTop: 16,
    fontSize: 13,
    lineHeight: 18,
    color: '#9A9AA0',
    fontFamily: 'Pretendard-Regular',
  },
  verifyButton: {
    marginTop: 28,
    height: 54,
    borderRadius: 14,
    backgroundColor: '#3AF8FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledButton: {
    opacity: 0.45,
  },
  verifyButtonText: {
    color: '#04342C',
    fontSize: 17,
    fontFamily: 'Pretendard-Bold',
  },
  changeButton: {
    minHeight: 44,
    marginTop: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  changeText: {
    color: '#9A9AA0',
    fontSize: 14,
    fontFamily: 'Pretendard-Regular',
  },
  changeTextLink: {
    color: '#3AF8FF',
    fontFamily: 'Pretendard-SemiBold',
  },
});

export default VerificationScreen;
