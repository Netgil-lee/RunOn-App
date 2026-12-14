import { AppState, Vibration } from 'react-native';
import * as Notifications from 'expo-notifications';
import { getCourseProgress, OFF_COURSE_M } from '../utils/courseGeo';

/**
 * 이 코스로 달리기: 코스에서 벗어났는지 지켜본다.
 *
 * 화면이 켜져 있을 때는 측정 화면의 위치 콜백이, 꺼져 있을 때는 백그라운드 위치 태스크가
 * 같은 check()를 부른다. 그래서 상태를 화면이 아니라 여기(모듈)에 둔다.
 * 코스에 한 번 올라선 뒤 100m 넘게 벗어나는 순간 한 번만 알리고, 돌아온 뒤 다시 벗어나면 또 알린다.
 */
const PUSH_CHANNEL_ID = 'runon-notifications'; // pushNotificationService가 만드는 채널

let route = null;
let reached = false;
let off = false;
let paused = false;

const courseFollowService = {
  start(courseRoute) {
    route = Array.isArray(courseRoute) && courseRoute.length >= 2 ? courseRoute : null;
    reached = false;
    off = false;
    paused = false;
  },

  stop() {
    route = null;
  },

  setPaused(value) {
    paused = !!value;
  },

  hasReached: () => reached,

  check(coord) {
    if (!route || paused) return;
    const progress = getCourseProgress(coord, route);
    if (!progress) return;
    if (progress.offMeters <= OFF_COURSE_M) reached = true;
    if (!reached) return;

    if (!off && progress.offMeters > OFF_COURSE_M) {
      off = true;
      Vibration.vibrate();
      // 화면이 꺼져 있으면 진동만으로는 놓치기 쉬워 알림도 보낸다
      if (AppState.currentState !== 'active') {
        Notifications.scheduleNotificationAsync({
          content: { title: '코스에서 벗어났어요', body: `코스에서 ${Math.round(progress.offMeters)}m 떨어져 있어요.`, sound: true },
          trigger: { channelId: PUSH_CHANNEL_ID },
        }).catch(() => {});
      }
    } else if (off && progress.offMeters < OFF_COURSE_M * 0.7) {
      off = false; // 경계에서 알림이 반복되지 않게 70m 안으로 들어와야 복귀로 본다
    }
  },
};

export default courseFollowService;
