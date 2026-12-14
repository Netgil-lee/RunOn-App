import {
  collection, addDoc, deleteDoc, doc, getDocs, query, where, serverTimestamp,
} from 'firebase/firestore';
import { firestore } from '../config/firebase';
import { simplifyRoute } from '../utils/courseGeo';

/**
 * 코스 후기 (러닝카페·푸드 상세에 러너가 올리는 달린 코스 + 후기)
 *
 * courseReviews/{id}:
 *   placeType 'cafes' | 'foods', placeId, placeName,
 *   authorId, authorName, authorImage, runningType,
 *   distanceMeters, durationSeconds, startTime(ISO), route [{ latitude, longitude }], text, createdAt
 */
const COLLECTION = 'courseReviews';
export const REVIEW_TEXT_MAX = 300;

const toMillis = (createdAt) => createdAt?.toMillis?.() ?? 0;

const courseReviewService = {
  /** 한 가게의 코스 후기, 최신순 */
  async listByPlace(placeType, placeId) {
    // 복합 색인을 만들지 않으려고 placeId로만 조회하고 나머지는 앱에서 거르고 정렬한다
    const snapshot = await getDocs(query(collection(firestore, COLLECTION), where('placeId', '==', placeId)));
    return snapshot.docs
      // 화면 사이로 넘길 수 있게 Timestamp는 숫자로 바꾼다
      .map((d) => ({ id: d.id, ...d.data(), createdAt: toMillis(d.data().createdAt) }))
      .filter((review) => review.placeType === placeType)
      .sort((a, b) => b.createdAt - a.createdAt);
  },

  async add({ place, placeType, author, runningType = null, record, text }) {
    const route = simplifyRoute(record.routeCoordinates);
    if (route.length < 2) throw new Error('경로가 없는 기록은 올릴 수 없어요.');
    const docRef = await addDoc(collection(firestore, COLLECTION), {
      placeType,
      placeId: place.id,
      placeName: place.name || '',
      authorId: author.uid,
      authorName: author.displayName || '러너',
      authorImage: author.photoURL || null,
      runningType,
      distanceMeters: Number(record.raw?.distanceMeters) || 0,
      durationSeconds: Number(record.raw?.durationSeconds) || 0,
      startTime: record.startTime,
      route,
      text: `${text || ''}`.trim().slice(0, REVIEW_TEXT_MAX),
      createdAt: serverTimestamp(),
    });
    return docRef.id;
  },

  async remove(reviewId) {
    await deleteDoc(doc(firestore, COLLECTION, reviewId));
  },
};

export default courseReviewService;
