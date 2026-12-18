import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { Timestamp } from "firebase-admin/firestore";
import { getRegionLockStatus } from "@/lib/regionLock";

// 전체 지역본부가 제작물 전송·조치결과 입력 두 프로세스 모두 지역본부/본사
// 단계까지 완전히 마감했을 때만 이 라운드를 "마감" 상태로 바꾼다(라운드
// 자체를 끝내는 버튼 — createRound/reopen과 달리 다른 라운드를 건드리지
// 않는다). 조건은 AdminBoard.tsx의 버튼 활성화 조건과 서버에서도 동일하게
// 재검증한다.
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ roundId: string }> }
) {
  const { roundId } = await params;

  const roundRef = adminDb.collection("rounds").doc(roundId);
  const snap = await roundRef.get();
  if (!snap.exists) {
    return NextResponse.json({ error: "ROUND_NOT_FOUND" }, { status: 404 });
  }
  if (snap.data()?.status !== "진행중") {
    return NextResponse.json({ error: "NOT_ACTIVE" }, { status: 400 });
  }

  const regionsSnap = await adminDb.collection("regions").get();
  if (regionsSnap.empty) {
    return NextResponse.json({ error: "NO_REGIONS" }, { status: 400 });
  }
  const locks = await Promise.all(regionsSnap.docs.map((d) => getRegionLockStatus(roundId, d.id)));
  const allFullyClosed = locks.every(
    (l) => l.submissionRegionClosed && l.submissionHqClosed && l.actionRegionClosed && l.actionHqClosed
  );
  if (!allFullyClosed) {
    return NextResponse.json({ error: "NOT_READY" }, { status: 400 });
  }

  const now = Timestamp.now();
  await roundRef.update({ status: "마감", closedAt: now });

  const updated = await roundRef.get();
  return NextResponse.json({ round: { id: roundId, ...updated.data() } });
}
