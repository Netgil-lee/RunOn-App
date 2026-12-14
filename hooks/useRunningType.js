import { useEffect, useRef, useState } from 'react';
import firestoreService from '../services/firestoreService';
import runningStatsService from '../services/runningStatsService';
import { judgeRunningType } from '../utils/runningType';

/**
 * 내 러닝 성향. 휴대폰의 러닝 기록으로 판정하고, 바뀌었으면 프로필(users.runningType)에 저장한다.
 * (저장해 둬야 다른 사람의 참여자 목록·코스 후기에 내 아이콘이 보인다)
 *
 * @param {string} userId
 * @param {string|null|undefined} savedType 프로필에 저장돼 있는 값. 아직 프로필을 못 읽었으면 undefined
 * @param {{ totalParticipated: number, thisMonth: number }} activity 모임 참여 횟수
 * @returns {string|null} RUNNING_TYPES의 키, 기록이 부족하면 null
 */
const useRunningType = (userId, savedType, activity) => {
  const [type, setType] = useState(savedType || null);
  const writtenRef = useRef(undefined); // 같은 값을 여러 번 저장하지 않게

  useEffect(() => {
    if (!userId || savedType === undefined) return undefined;
    let alive = true;
    runningStatsService.loadAllWorkouts().then(({ workouts }) => {
      if (!alive) return;
      const next = judgeRunningType(workouts, {
        meetingsThisMonth: activity?.thisMonth || 0,
        meetingsTotal: activity?.totalParticipated || 0,
      });
      setType(next);
      if (next !== (savedType || null) && next !== writtenRef.current) {
        writtenRef.current = next;
        firestoreService.updateUserProfile(userId, { runningType: next }).catch(() => {});
      }
    }).catch(() => {});
    return () => { alive = false; };
  }, [userId, savedType, activity?.thisMonth, activity?.totalParticipated]);

  return type;
};

export default useRunningType;
