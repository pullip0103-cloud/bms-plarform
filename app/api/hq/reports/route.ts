import { NextResponse } from "next/server";
import { checkReportReady, startReportJob, getJobStatus } from "@/lib/reportJob";

// 본사가 "리포트 다운로드" 버튼을 눌렀을 때 호출하는 시작 엔드포인트.
// Render에서 실측한 결과 지역본부 1개 생성에만 약 77초(Chromium 콜드 실행
// 포함)가 걸려, 13개+종합본을 한 HTTP 요청 안에서 동기로 다 만들면 Render의
// 요청 타임아웃에 걸려 502가 난다(2026-12-16 실배포 테스트로 확인) — 그래서
// 이 엔드포인트는 생성을 "시작"만 하고 즉시 202로 응답한다. 진행 상태는
// /api/hq/reports/status를 폴링하고, 완료되면 /api/hq/reports/download로
// 받는다.
export async function POST() {
  const ready = await checkReportReady();
  if (!ready.ok) {
    const status = ready.error === "NOT_READY" ? 403 : 409;
    return NextResponse.json({ error: ready.error }, { status });
  }

  startReportJob();
  return NextResponse.json({ status: getJobStatus().status }, { status: 202 });
}

export async function GET() {
  return NextResponse.json({ ...getJobStatus(), buildMarker: "disk-streamed-zip-v3" });
}
