# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 프로젝트 개요

**RunOn** — iOS 전용 러닝 커뮤니티 앱 (React Native + Expo, Firebase 백엔드)
- Bundle ID: `com.runon.app`
- 현재 버전: `1.1.55` (buildNumber: `208`)
- Firebase 프로젝트: `runon-production-app`
- EAS 프로젝트 ID: `b2ec1d33-1054-4404-b072-623c6cd66588`

## 개발 명령어

```bash
# 개발 서버 시작 (LAN 모드)
npm start           # expo start --host lan
npm run ios         # iOS 시뮬레이터
npm run android     # Android

# 테스트
npx jest                          # 전체 테스트
npx jest __tests__/App.test.tsx   # 단일 테스트 파일

# EAS 빌드
eas build --platform ios --profile development
eas build --platform ios --profile production

# Firebase Functions 배포
cd functions && npm run deploy
```

## 아키텍처 구조

### 진입점 및 초기화 흐름

`App.js` → Firebase 초기화(`config/firebase.js`) → 폰트 로딩 → `NavigationContainer` → `AppNavigator`

앱 시작 시 컨텍스트 Provider 중첩 순서 (바깥→안):
`NetworkProvider` → `AuthProvider` → `PremiumProvider` → `NotificationSettingsProvider` → `EventProvider` → `CommunityProvider` → `GuideProvider`

### 네비게이션 구조 (`navigation/AppNavigator.js`)

인증 상태에 따라 세 가지 Stack을 조건부 렌더링:
- **비로그인**: `Login` → `PhoneAuth` → `Verification` → `AppIntro/AppGuide`
- **온보딩 미완료**: `Onboarding` → `AppIntro`
- **로그인 완료**: `Main`(BottomTab) + 모달 스택 전체

BottomTab 5개: `홈(HomeTab)` / `모임(ScheduleTab)` / `지도(MapTab)` / `커뮤니티(CommunityTab)` / `프로필(ProfileTab)`

### 상태 관리 패턴

**Context API** 전용 — Redux/Zustand 없음.
- `AuthContext`: Firebase Auth 상태, 온보딩 완료 여부, 전화번호 인증 흐름
- `PremiumContext`: IAP 구독 상태 (`react-native-iap`), Firestore에서 프리미엄 여부 확인
- `EventContext`: 모임/미팅 알림 배지
- `CommunityContext`: 커뮤니티 알림 배지
- `NetworkContext`: 오프라인 감지

비즈니스 로직의 일부는 `viewmodels/AuthViewModel.js`로 분리 (패턴 미완성, 현재 Auth만 적용).

### 핵심 서비스 레이어 (`services/`)

| 서비스 | 역할 |
|---|---|
| `firestoreService.js` | Firestore CRUD 통합 클래스 (class 패턴) |
| `backgroundLocationService.js` | `expo-task-manager` 백그라운드 위치 태스크, AsyncStorage 버퍼 (`@runon:background_location_buffer_v1`) |
| `runningTrackingSessionService.js` | 러닝 세션 영속화 (`@runon:active_running_session_v1`), 24시간 초과 시 자동 폐기 |
| `appleFitnessService.js` | HealthKit 연동 (iOS only, 동적 임포트로 시뮬레이터 크래시 방지) |
| `runOnRunningService.js` | 러닝 결과를 Firestore에 저장 |
| `paymentService.js` | IAP 구독/일회성 결제 처리, 영수증 검증 |
| `pushNotificationService.js` | FCM 푸시 알림, 네비게이션 핸들러 |
| `kakaoPlacesService.js` | Kakao REST API로 장소 검색 |
| `weatherAlertService.js` | 날씨 API 연동 |
| `geofirestoreService.js` | 위치 기반 Firestore 쿼리 (geofirestore) |

### 러닝 트래킹 아키텍처 (`screens/RunningTrackerScreen.js`)

포그라운드 + 백그라운드 이중 위치 추적:
- **포그라운드**: `expo-location` watchPositionAsync (고정밀)
- **백그라운드**: `backgroundLocationService`의 TaskManager 태스크가 AsyncStorage 버퍼에 좌표 적재 → 포그라운드 복귀 시 `consumeBuffer()`로 소비
- 거리 계산: Haversine 공식 내장, 중복/이상 좌표 필터링 (2.5초/8m 윈도우)
- 세션 복구: 앱 종료 후 재진입 시 `runningTrackingSessionService.load()`로 자동 복구
- 완료 후 Apple Fitness(HealthKit)에 운동 기록 저장 → `RunningResult` 화면으로 이동
- 화면: 종료는 "길게 눌러 종료"(0.9초), 종료 직후 요약과 `RunningResult`는 `components/RunSummary.js`를 함께 쓰고 숫자 표시는 `utils/runDisplay.js`. 스펙과 결정 기록은 `design/running-tracker-redesign/`

### 홈 (`screens/HomeScreen.js`)

위→아래: 상단바 → 배너 → 바로가기 5개 → 다가오는 내 모임 → 2칸 타일 → 내 주변 모임 → 러닝카페·푸드. 섹션 컴포넌트는 `components/home/`, 스펙과 결정 기록은 `design/home-redesign/`.
- 날씨: `hooks/useHomeWeather.js`가 위치·날씨·대기질을 한 번 조회 → 상단바 칩과 날씨 상세 시트(`WeatherCard`, 표시 전용)가 함께 사용
- 2칸 타일: `hooks/useHomeSummary.js` (주간 거리는 러닝 통계 화면과 같은 `utils/runningStats` 집계, 주간 목표는 러닝 레벨별 기본값)
- 배너: `adBanners` 문서의 `placement`(`popup`/`home`/`both`, 없으면 `popup`)로 팝업과 홈 배너를 구분
- 모임 `date`/`time`은 문자열(형식 혼재) → `utils/eventDateTime.js`로 파싱. 모임 사진은 `imageUrl`(Storage `event-images/events/{eventId}/`), 지역 필드는 없어 지역 칩은 `utils/eventRegion.js`(장소명 + 좌표 근사)로 분류

### 모임탭 (`screens/ScheduleScreen.js`)

한 파일에 모임탭 첫 화면(`ScheduleScreen`), 목록 한 줄(`ScheduleCard`), 모임 만들기 4단계(`RunningEventCreationFlow`)가 함께 있다. 첫 화면은 "같이 달리기 / 러닝 피드" 전환 아래에 다가오는 내 모임 1개 + 목록 탭(참여 중 / 내가 만든 / 종료). 다른 화면의 `showMyJoined` / `showMyCreated` / `showEndedEvents` 파라미터는 해당 탭을 연다. 스타일은 화면별로 `createTabStyles`, `createFlowStyles`(둘 다 `isDark`를 받는다)와 공용 `createStyles`로 나뉜다. 스펙과 결정 기록은 `design/schedule-tab-redesign/`, `design/create-flow-redesign/`.

### 커뮤니티탭 (`screens/CommunityScreen.js`)

탭은 채팅 / 게시판 두 개(모임 목록은 지도탭과 홈). 다른 화면은 `activeTab: '채팅' | '게시판'` 파라미터로 탭을 연다. 채팅 목록은 종료·삭제된 모임의 채팅방을 빼고 최근 대화 순, 안 읽은 수는 `notifications`의 `message` 알림으로 센다. 시각 문구·거르기·정렬·게시글 분류는 `utils/communityList.js`(채팅방 `ChatScreen`, 게시글 `PostDetailScreen`도 함께 사용). 스펙과 결정 기록은 `design/community-tab-redesign/`.

### 회원가입·온보딩

`LoginScreen`(번호 + 약관) → `VerificationScreen`(6칸 인증번호, 다 채우면 자동 확인) → `OnboardingScreen`(4단계: 기본 정보 / 러닝 레벨 / 달리는 곳 / 러닝 취향) → `AppIntroScreen`(알림·Apple 건강 권한 확인, 여기서 `completeOnboarding`). 단계 진행 판정과 생년월일 해석은 `utils/onboardingSteps.js`. 로그인 전 두 화면은 다크 고정. 스펙과 결정 기록은 `design/onboarding-redesign/`.

### 프로필 (`screens/ProfileScreen.js`, `screens/ParticipantScreen.js`)

프로필 탭은 상단 기본 정보 아래에 "러닝 프로필 / 커뮤니티 활동" 두 탭, 참여자 프로필은 탭 없이 한 화면. 두 화면이 `components/profile/ProfileSections.js`의 카드(러닝 취향·활동 숫자·러닝 매너·받은 태그)와 `MannerDistanceDisplay`를 함께 쓴다. 매너거리 단계, 받은 태그 해석, 나와 같은 취향 표시는 `utils/profileView.js`. 스펙과 결정 기록은 `design/profile-redesign/`.

### 코스 후기 · 이 코스로 달리기 · 러닝 혜택 인증

- **코스 후기**: 러닝카페·푸드 상세의 `components/map/CourseReviewSection.js` → `CourseReviewDetailScreen`(지도 확대, 삭제·신고) / `CourseReviewUploadScreen`. Firestore `courseReviews`(`services/courseReviewService.js`). 가게에서 500m 안을 지난 RunOn 기록만 올릴 수 있고 경로는 500점으로 줄여 저장. 좌표 계산은 `utils/courseGeo.js`
- **이 코스로 달리기**: `RunningTracker`에 `followCourse` 파라미터를 넘기면 흐린 코스 선 + 둘째 알약이 더해진다. 코스에 한 번 올라선 뒤 100m 넘게 벗어나면 진동, 화면이 꺼져 있으면 로컬 알림
- **러닝 성향 8종**: 판정 `utils/runningType.js`(최근 8주, 5회 미만이면 없음), 아이콘 `components/RunningTypeIcon.js`. 내 프로필을 열 때 `hooks/useRunningType.js`가 판정해 `users.runningType`에 저장 → 참여자 목록·코스 후기에 표시
- **러닝 혜택 인증**: 가게 QR은 `runon://benefit/{cafes|foods}/{가게 ID}` 링크(아이폰 카메라로 찍음, 앱 안 스캐너 없음) → `BenefitCertifyScreen`. 오늘 달린 기록만, 최소 거리는 혜택 문구의 "Nkm"를 읽음(`parseBenefitMinKm`), 가게 100m 안에서만, 같은 기록은 가게당 한 번(`benefitRedemptions`, 규칙은 `utils/benefitCertify.js`)

### 하단 탭바 (`components/PillTabBar.js`)

화면 위에 떠 있는 알약 모양(반투명 + 블러)이라 레이아웃 공간을 차지하지 않는다. 탭 화면의 스크롤 하단 여백과 하단 고정 버튼은 `constants/layout.js`의 `useTabBarSpace()`만큼 띄울 것.

### 지도 (`screens/MapScreen.js`)

카카오맵을 **WebView**로 렌더링 (`components/HanRiverMap.js`, `components/RouteMap.js`). React Native ↔ WebView 간 `postMessage`/`onMessage`로 통신.

바텀시트(`@gorhom/bottom-sheet`, 3단)의 목록은 `components/map/`(`SheetParts`, `EventCard`, `PlaceRow`)로 그린다. 접힌 상태 높이는 `SHEET_COLLAPSED_VISIBLE_HEIGHT`이고, 제목 줄 아래 한 칸이 접히면 미리보기·펼치면 검색창으로 바뀐다. 정렬·칩 필터·거리 문구는 `utils/mapSheetList.js`, 영업 상태는 `utils/openStatus.js`. 모임은 처음엔 전체를 불러오고 현재 위치 버튼을 누르면 반경 3km로 좁혀진다(`isNearbyFiltered`). 카페·푸드는 항상 전체.

### 환경 설정 (`config/environment.js`)

`__DEV__`로 dev/staging/prod 자동 분기. 모든 API 키는 `config/environment.js`에서 `Constants.expoConfig.extra`를 통해 로드. TestFlight에서는 `prod` 환경 사용.

### 결제 구독 제품 ID

- `com.runon.app.premium.monthly` (월간 구독)
- `com.runon.app.premium.yearly` (연간 구독)
- `com.runon.app.premium.lifetime` (영구 소비성)

### 딥링크 스킴

`runon://event/{eventId}` → `MapTab`의 해당 이벤트로 이동. iOS 네이티브 스킴(`com.runon.app`), Expo 스킴(`exp+runon`) 모두 허용.

### Firebase Functions (`functions/`)

Cloud Functions 별도 패키지. 주요 용도: 푸시 알림 발송, 영수증 검증(`receiptValidationService`), Garmin 연동.

## iOS 빌드 관련

- `UIBackgroundModes`: `location`, `remote-notification` 활성화 필수
- HealthKit 퍼미션은 `Info.plist`에서 `NSHealthShareUsageDescription` / `NSHealthUpdateUsageDescription` 관리
- EAS `production` 프로필: Node `18.18.0`, `--legacy-peer-deps` 필수

## 디자인 시스템

앱 전체 다크 테마, 핵심 색상:
- `PRIMARY`: `#3AF8FF` (시안)
- `BACKGROUND`: `#000000`
- `SURFACE`: `#1F1F24`
- 폰트: `Pretendard` (기본), `Gold` (브랜드)
