import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { SURVEY_RESULTS_TOKEN } from "@/lib/surveyResultsToken";

// 결과 조회 API도 결과 페이지와 같은 토큰을 요구한다 — 페이지 경로만 막아두면
// 이 API 주소를 직접 호출해 우회할 수 있기 때문.
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  if (token !== SURVEY_RESULTS_TOKEN) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const snap = await adminDb.collection("surveyResponses").orderBy("createdAt", "desc").get();
  const responses = snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      role: data.role,
      regionId: data.regionId ?? null,
      regionName: data.regionName ?? null,
      branchId: data.branchId ?? null,
      branchName: data.branchName ?? null,
      q2Pain: data.q2Pain ?? [],
      q2PainOther: data.q2PainOther ?? null,
      q3Pain: data.q3Pain ?? [],
      q3PainOther: data.q3PainOther ?? null,
      q4Pros: data.q4Pros ?? [],
      q4ProsOther: data.q4ProsOther ?? null,
      q5Pros: data.q5Pros ?? [],
      q5ProsOther: data.q5ProsOther ?? null,
      q6Improvement: data.q6Improvement ?? null,
      createdAt: data.createdAt?.toDate?.().toISOString() ?? null,
    };
  });

  return NextResponse.json({ responses });
}
