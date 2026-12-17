import { adminDb } from "./firebase/admin";
import { getRegionLockStatus } from "./regionLock";

// 본사 "리포트 다운로드" 버튼의 활성화 조건(AdminBoard.tsx와 동일 기준) —
// 전체 지역본부가 "조치결과 입력" 프로세스까지 본사 마감(actionHqClosed=true)
// 완료했을 때만 생성 가능. 서버에서도 재검증한다.
export async function checkReportReady(): Promise<{ ok: true } | { ok: false; error: string }> {
  const roundSnap = await adminDb.collection("rounds").where("status", "==", "진행중").limit(1).get();
  if (roundSnap.empty) return { ok: false, error: "NO_ACTIVE_ROUND" };
  const roundId = roundSnap.docs[0].id;

  const regionsSnap = await adminDb.collection("regions").orderBy("name").get();
  const regionIds = regionsSnap.docs.map((d) => d.id);
  if (regionIds.length === 0) return { ok: false, error: "NO_REGIONS" };

  const locks = await Promise.all(regionIds.map((id) => getRegionLockStatus(roundId, id)));
  const allActionClosed = locks.every((l) => l.actionHqClosed);
  if (!allActionClosed) return { ok: false, error: "NOT_READY" };

  return { ok: true };
}
