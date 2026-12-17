// GitHub Actions 워크플로우(.github/workflows/generate-report.yml)에서
// 실행되는 리포트 생성 스크립트. 로컬 CLI(scripts/buildRoundPdf.mjs,
// msedge.exe 사용)와 달리, 서버 API 라우트가 쓰던 것과 동일한
// puppeteer-core + @sparticuz/chromium(lib/reportPdfRender.ts)으로
// HTML→PDF를 렌더링한다 — GitHub Actions의 Ubuntu 러너는 Render 무료
// 플랜과 달리 메모리 7GB+라 OOM 걱정 없이 이 경로를 그대로 쓸 수 있다
// (2026-12-17, Render 무료 플랜 메모리 한도 문제로 이쪽으로 전환).
//
// 항상 "진행중" 상태인 라운드를 대상으로 하며, 결과는 현재 작업 디렉토리에
// report.zip으로 저장한다(워크플로우가 이어서 actions/upload-artifact로
// 업로드).
import fs from "fs";
import AdmZip from "adm-zip";
import { adminDb } from "../lib/firebase/admin.ts";
import {
  fetchRoundData,
  groupItemsByRegion,
  buildRegionHtml,
  buildHqHtml,
  injectRegionBookmarksToBuffer,
  regionReportFileName,
  combinedReportFileName,
} from "../lib/reportPdf.ts";
import { htmlToPdfBuffer } from "../lib/reportPdfRender.ts";

async function main() {
  const roundSnap = await adminDb.collection("rounds").where("status", "==", "진행중").limit(1).get();
  if (roundSnap.empty) throw new Error("NO_ACTIVE_ROUND");
  const roundId = roundSnap.docs[0].id;

  const { round, items } = await fetchRoundData(roundId);
  const regionGroups = groupItemsByRegion(items);
  console.log(`라운드: ${round.name} | 지역본부 ${regionGroups.length}개 | 전체 건수: ${items.length}`);

  const zip = new AdmZip();

  for (const g of regionGroups) {
    console.log(`생성 중: ${g.name}...`);
    const html = buildRegionHtml(round, g.name, g.id, g.items);
    const pdfBytes = await htmlToPdfBuffer(html);
    const withBookmarks = await injectRegionBookmarksToBuffer(pdfBytes, [g], { topLevelIsRegion: false });
    zip.addFile(regionReportFileName(g.name), withBookmarks);
  }

  console.log("생성 중: 종합...");
  const hqHtml = buildHqHtml(round, regionGroups);
  const hqPdfBytes = await htmlToPdfBuffer(hqHtml);
  const hqWithBookmarks = await injectRegionBookmarksToBuffer(hqPdfBytes, regionGroups);
  zip.addFile(combinedReportFileName(), hqWithBookmarks);

  fs.writeFileSync("report.zip", zip.toBuffer());
  console.log("완료: report.zip");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
