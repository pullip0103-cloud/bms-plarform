import { connection } from "next/server";
import { NextResponse } from "next/server";
import { downloadReportArtifact } from "@/lib/githubActions";
import { getCurrentRunId } from "@/lib/reportRunState";
import { reportZipFileName } from "@/lib/reportPdf";

// GitHub Actions run이 끝난(status: "completed", conclusion: "success") 뒤
// 아티팩트 ZIP을 실제로 내려받는 엔드포인트. /api/hq/reports가 completed를
// 보여준 다음에만 의미가 있다 — 아직 끝나지 않았으면 404. GET만 있고
// 매개변수가 없어 이 프로젝트의 cacheComponents 설정 아래서는 Next.js가
// 빌드 타임에 정적으로 캐시해버릴 수 있다 — cacheComponents와는
// `dynamic = "force-dynamic"`이 충돌하므로, 대신 connection()으로 매 요청마다
// 실제로 실행되도록 고정한다.
export async function GET() {
  await connection();
  const runId = getCurrentRunId();
  if (runId === null) {
    return NextResponse.json({ error: "NOT_DONE" }, { status: 404 });
  }

  let zipBuffer: Buffer;
  try {
    zipBuffer = await downloadReportArtifact(runId);
  } catch {
    return NextResponse.json({ error: "NOT_DONE" }, { status: 404 });
  }

  const encodedName = encodeURIComponent(reportZipFileName());
  return new NextResponse(new Uint8Array(zipBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodedName}`,
      "Content-Length": String(zipBuffer.length),
    },
  });
}
