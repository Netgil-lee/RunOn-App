import {
  collection, doc, getDocs, setDoc, query, where, serverTimestamp,
} from 'firebase/firestore';
import { firestore } from '../config/firebase';
import { getRecordKey } from '../utils/benefitCertify';
import { getWorkoutDistanceMeters } from '../utils/runningWorkouts';

/**
 * 러닝 혜택 인증 기록
 *
 * benefitRedemptions/{userId}_{placeId}_{기록 시작 시각}:
 *   userId, userName, placeType, placeId, placeName, recordKey, recordStartTime, distanceMeters, createdAt
 * 문서 ID가 기록마다 하나라서 같은 기록을 같은 가게에서 두 번 쓸 수 없다 (규칙에서 수정 금지).
 */
const COLLECTION = 'benefitRedemptions';

const benefitService = {
  /** 이 가게에서 내가 이미 쓴 기록의 키 */
  async getUsedKeys(userId, placeId) {
    const snapshot = await getDocs(query(
      collection(firestore, COLLECTION),
      where('userId', '==', userId),
      where('placeId', '==', placeId),
    ));
    return new Set(snapshot.docs.map((d) => d.data().recordKey));
  },

  async redeem({ userId, userName, place, placeType, record }) {
    const recordKey = getRecordKey(record);
    await setDoc(doc(firestore, COLLECTION, `${userId}_${place.id}_${recordKey}`), {
      userId,
      userName: userName || '', // 관리자 대시보드 목록에 바로 보이게
      placeType,
      placeId: place.id,
      placeName: place.name || '',
      recordKey,
      recordStartTime: record.startTime,
      distanceMeters: getWorkoutDistanceMeters(record),
      createdAt: serverTimestamp(),
    });
  },
};

export default benefitService;
