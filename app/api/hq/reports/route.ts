import { NextResponse } from "next/server";
import AdmZip from "adm-zip";
import { adminDb } from "@/lib/firebase/admin";
import { getRegionLockStatus } from "@/lib/regionLock";
import {
  fetchRoundData,
  groupItemsByRegion,
  buildRegionHtml,
  buildHqHtml,
  injectRegionBookmarksToBuffer,
  regionReportFileName,
  combinedReportFileName,
  reportZipFileName,
} from "@/lib/reportPdf";
import { htmlToPdfBuffer, closeSharedBrowser } from "@/lib/reportPdfRender";

// 본사가 "리포트 다운로드" 버튼을 눌렀을 때, 현재 진행중인 라운드의 전체
// 지역본부용 PDF(지역본부당 1개) + 본사용 종합 PDF(전체 지역본부 합본)를
// 그 요청 안에서 즉시 생성해 ZIP으로 묶어 반환한다 — 미리 만들어두는 배치가
// 아니라, 누를 때마다 Firestore 최신 데이터 기준으로 새로 만든다(2026-12-16).
//
// 활성화 조건(AdminBoard.tsx의 버튼과 동일 기준, 서버에서도 재검증):
// 전체 지역본부가 "조치결과 입력" 프로세스까지 본사 마감(actionHqClosed=true)
// 완료했을 때만 생성 가능 — 버튼이 비활성 상태에서 혹시 직접 호출되어도
// 막는다.
export async function GET() {
  const roundSnap = await adminDb.collection("rounds").where("status", "==", "진행중").limit(1).get();
  if (roundSnap.empty) {
    return NextResponse.json({ error: "NO_ACTIVE_ROUND" }, { status: 409 });
  }
  const roundId = roundSnap.docs[0].id;

  const regionsSnap = await adminDb.collection("regions").orderBy("name").get();
  const regionIds = regionsSnap.docs.map((d) => d.id);
  if (regionIds.length === 0) {
    return NextResponse.json({ error: "NO_REGIONS" }, { status: 409 });
  }

  const locks = await Promise.all(regionIds.map((id) => getRegionLockStatus(roundId, id)));
  const allActionClosed = locks.every((l) => l.actionHqClosed);
  if (!allActionClosed) {
    return NextResponse.json({ error: "NOT_READY" }, { status: 403 });
  }

  const { round, items } = await fetchRoundData(roundId);
  const regionGroups = groupItemsByRegion(items);

  const zip = new AdmZip();
  try {
    for (const g of regionGroups) {
      const html = buildRegionHtml(round, g.name, g.id, g.items);
      const pdfBytes = await htmlToPdfBuffer(html);
      const withBookmarks = await injectRegionBookmarksToBuffer(pdfBytes, [g], { topLevelIsRegion: false });
      zip.addFile(regionReportFileName(g.name), withBookmarks);
      console.log("리포트 생성:", g.name);
    }

    const hqHtml = buildHqHtml(round, regionGroups);
    const hqPdfBytes = await htmlToPdfBuffer(hqHtml);
    const hqWithBookmarks = await injectRegionBookmarksToBuffer(hqPdfBytes, regionGroups);
    zip.addFile(combinedReportFileName(), hqWithBookmarks);
    console.log("리포트 생성: 종합");
  } finally {
    await closeSharedBrowser();
  }

  const zipBuffer = zip.toBuffer();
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
