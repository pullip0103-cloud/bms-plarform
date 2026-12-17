import { NextResponse } from "next/server";
import { checkReportReady } from "@/lib/reportReadiness";
import { dispatchReportWorkflow, findLatestRun, getRunStatus } from "@/lib/githubActions";
import { setCurrentRunId, getCurrentRunId } from "@/lib/reportRunState";

// 본사가 "리포트 다운로드" 버튼을 눌렀을 때 호출하는 시작 엔드포인트.
// Render 자체 Chromium 렌더링은 무료 플랜 512MB 메모리 한도에 걸려 실패해
// (2026-12-16~17 cgroup 메모리 실측으로 확인) 무거운 PDF 생성 자체를
// GitHub Actions(호스티드 러너, 메모리 7GB+)로 옮겼다. 이 라우트는 Render가
// GitHub API로 workflow_dispatch를 트리거하고 run id만 찾아 저장, 실제
// 생성은 GitHub 쪽에서 진행된다. 진행 상태는 /api/hq/reports를 폴링하고,
// 완료되면 /api/hq/reports/download로 받는다.
export async function POST() {
  const ready = await checkReportReady();
  if (!ready.ok) {
    const status = ready.error === "NOT_READY" ? 403 : 409;
    return NextResponse.json({ error: ready.error }, { status });
  }

  const { dispatchedAt } = await dispatchReportWorkflow();

  // workflow_dispatch 응답엔 run id가 없어서, 방금 시작된 run을 찾기 위해
  // 짧게 재시도 폴링한다 — GitHub이 dispatch 요청을 실제 run으로 반영하는
  // 데 수 초 걸릴 수 있다.
  let run = null;
  for (let i = 0; i < 6; i++) {
    run = await findLatestRun(dispatchedAt);
    if (run) break;
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }

  if (!run) {
    return NextResponse.json({ error: "RUN_NOT_FOUND" }, { status: 502 });
  }

  setCurrentRunId(run.id);
  return NextResponse.json({ status: run.status }, { status: 202 });
}

export async function GET() {
  const runId = getCurrentRunId();
  if (runId === null) {
    return NextResponse.json({ status: "idle" });
  }
  const { status, conclusion } = await getRunStatus(runId);
  return NextResponse.json({ status, conclusion });
}
