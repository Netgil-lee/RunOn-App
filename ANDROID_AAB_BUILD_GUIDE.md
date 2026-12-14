# Android AAB 빌드 가이드 (Google Play 프로덕션 배포)

> **⚠️ 필수**: AAB 빌드 시 반드시 이 가이드를 따를 것. EAS Build가 아닌 **로컬 빌드**를 사용해야 함.

---

## 왜 로컬 빌드인가?

EAS Build는 Expo 서버에 저장된 별도의 키스토어(`Build Credentials zuYGdbj8Rf`)를 사용하며,
이 키의 SHA1(`9F:28:FE:68:...`)은 Google Play에 등록된 업로드 키와 **다르다**.

로컬 빌드는 `android/keystore.properties` → `android/app/upload-keystore.jks`를 직접 사용하므로
Google Play가 요구하는 올바른 키(SHA1: `02:48:73:8E:...`)로 서명된다.

| 빌드 방식 | 서명 키 SHA1 | Google Play 호환 |
|-----------|-------------|-----------------|
| **로컬 `./gradlew bundleRelease`** | `02:48:73:8E:D2:E3:5E:BD:06:69:FB:9C:6E:4D:90:30:4C:F4:13:B8` | ✅ 일치 |
| EAS Build (원격) | `9F:28:FE:68:58:72:58:D6:BB:40:1B:9D:FB:D2:7E:FC:78:F3:F8:45` | ❌ 불일치 |

---

## 빌드 절차

### 1단계: 버전 올리기

**두 곳 모두** 버전을 올려야 한다:

**`app.json`** (Expo 설정):
```json
"version": "X.Y.Z",
"android": {
  "versionCode": N
}
```

**`android/app/build.gradle`** (네이티브 설정 — 로컬 빌드는 이 값을 사용):
```gradle
versionCode N
versionName "X.Y.Z"
```

> `versionCode`는 Google Play에 업로드할 때마다 반드시 1씩 올려야 한다.
> 두 파일의 version/versionCode 값이 반드시 일치해야 한다.

### 2단계: 로컬 AAB 빌드

```bash
cd android
./gradlew bundleRelease
```

빌드 시간: 약 1~3분

### 3단계: AAB 파일 확인

생성 위치:
```
android/app/build/outputs/bundle/release/app-release.aab
```

### 4단계: 서명 키 검증 (선택, 권장)

```bash
keytool -printcert -jarfile android/app/build/outputs/bundle/release/app-release.aab | grep "SHA1:"
```

결과가 아래와 일치해야 함:
```
SHA1: 02:48:73:8E:D2:E3:5E:BD:06:69:FB:9C:6E:4D:90:30:4C:F4:13:B8
```

### 5단계: Google Play Console 업로드

`app-release.aab` 파일을 Google Play Console → 프로덕션 트랙에 업로드

---

## 키스토어 정보

| 항목 | 값 |
|------|---|
| 키스토어 파일 | `android/app/upload-keystore.jks` |
| 설정 파일 | `android/keystore.properties` |
| 키 별칭 | `upload` |
| SHA1 | `02:48:73:8E:D2:E3:5E:BD:06:69:FB:9C:6E:4D:90:30:4C:F4:13:B8` |

> 키스토어 비밀번호는 `KEYSTORE_BACKUP_INFO.md` 참고

---

## 자주 하는 실수

### ❌ EAS Build로 AAB 생성
```bash
# 이렇게 하면 안 됨! (EAS 서버의 다른 키스토어로 서명됨)
eas build --platform android --profile production
```

### ❌ build.gradle 버전을 안 올림
```
# app.json만 올리고 build.gradle을 안 올리면
# 로컬 빌드는 build.gradle의 이전 versionCode를 사용하여 Google Play 업로드 거부됨
```

### ❌ 두 파일의 버전이 불일치
```
# app.json: versionCode 17, version "1.0.3"
# build.gradle: versionCode 16, versionName "1.0.2"
# → 반드시 두 파일을 동일하게 맞출 것
```

---

## 빌드 이력

| 날짜 | 버전 | versionCode | 비고 |
|------|------|-------------|------|
| 2026-03-17 | 1.0.3 | 17 | 지도/위치 수정, 로컬 빌드로 전환 |
| 2026-05-13 | 1.0.6 | 20 | FCM(google-services), 알림 채널·커뮤니티 푸시 딥링크 |
| 2026-05-14 | 1.0.7 | 21 | 러닝 피드에서 이동 경로 미니맵 비표시 |
| 2026-05-23 | 1.0.8 | 22 | Health Connect·러닝 추적·공유 UI 개선 |
| 2026-06-13 | 1.0.9 | 23 | 카카오맵→구글맵 전환, 다크/라이트 테마, 백그라운드 추적·UI 개선 |
| 2026-06-30 | 1.0.10 | 24 | Health Connect 연동·러닝피드 경로, 토글 슬라이딩 모션, 폰트 스케일 고정, 앱아이콘 여백, 설정 건강데이터 접근 |
| 2026-07-13 | 1.0.11 | 25 | Health Connect 칼로리(TotalCaloriesBurned) 권한 제거 — Play 정책 반려 대응 |
| 2026-07-14 | 1.0.12 | 26 | 구형 기기(Android 12 미만, 예: 갤럭시 노트9/Android 10) 첫 실행 즉시 강제 종료 수정 — 스플래시 테마 부모를 Theme.SplashScreen 으로 복구 |
| 2026-07-27 | 1.0.13 | 27 | 홈 광고 팝업(adBanners) 이식 — iOS 1.1.39 대응, 구 인앱 업데이트 알림 제거(강제 업데이트로 일원화) |
| 2026-08-05 | 1.0.14 | 28 | 광고 팝업 다중 배너 캐러셀(자동 전환·무한 루프, appConfig/adBanner 주기), 모임 생성 2단계 카카오 장소 검색 + 중앙 핀 확정 지도 |
| 2026-08-08 | 1.0.15 | 29 | 모임 생성 2단계 장소 확정 시 앱 강제 종료 수정 |
| 2026-09-24 | 1.0.16 | 30 | 러닝 통계 화면(주/월/년 거리·평균 거리·평균 페이스) — iOS 이식, Health Connect 조회 전체 페이지 읽기·통계 조회 시 경로 생략 |
| 2026-11-20 | 1.0.17 | 32 | 알약 탭바(글래스 캡슐 슬라이드 모션)·홈 개편, 모임 12시간 경과 자동 종료, 러닝 피드 스크롤 강제 종료 수정, 라이트모드 아이콘 색상, 공유 이미지 폰트/장소 하단 잘림 수정, 모임 만들기 단계 하단 콘텐츠 잘림 수정 |
| 2026-11-21 | 1.0.18 | 33 | 1.0.17 이후 버전 상향 재빌드 (코드 변경 없음) |
| 2026-11-23 | 1.0.19 | 34 | 지도 바텀시트 개선 — 접힌 상태 미리보기, 모임 사진 카드, 카페·푸드 사진 행(혜택·영업 상태), 칩 필터, 빈 상태 안내 |
| 2026-11-30 | 1.0.20 | 35 | 회원가입·온보딩 4단계, 프로필·참여자 프로필·매너거리 메달, 빈 상태 아이콘, 모임탭·모임 만들기·커뮤니티탭 개편, 설정·러닝 피드·러닝 통계 개편, 게시판 댓글 프로필 사진 수정 |
| 2026-12-02 | 1.0.21 | 36 | 러닝 측정 화면 개편 — 거리 크게 표시, 길게 눌러 종료, 종료 직후 전체 화면 요약, 결과 화면(이번 주 목표·공유하기), 지도탭 러닝 시작 버튼 위치 수정 |
| 2026-12-03 | 1.0.22 | 37 | 러닝 피드 지도에서 이동 경로가 가운데 오도록 수정 |
| 2026-12-14 | 1.0.23 | 38 | 코스 후기, 이 코스로 달리기, 러닝 성향 8종, 가게 QR 러닝 혜택 인증 |

---

**작성일**: 2026-03-17
**최종 업데이트**: 2026-12-03
