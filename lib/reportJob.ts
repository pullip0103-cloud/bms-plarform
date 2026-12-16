// 리포트(13개 지역본부용 + 1개 종합) 생성을 백그라운드 작업으로 돌리기
// 위한 모듈 스코프 상태. Render에서 실제로 테스트한 결과 지역본부 1개만
// 생성하는 데도 약 77초(Chromium 콜드 실행 포함)가 걸려, 14개를 전부 동기
// HTTP 요청 안에서 처리하면 Render의 요청 타임아웃에 걸려 502가 발생함을
// 확인했다(2026-12-16). 그래서 버튼을 누르면 즉시 작업을 "시작"만 하고
// 202로 응답하고, 화면이 주기적으로 진행 상태를 폴링하다가 완료되면 별도
// 다운로드 엔드포인트로 ZIP을 받는 구조로 바꿨다.
//
// Render의 이 웹서비스는 요청마다 새로 뜨는 서버리스가 아니라 `next start`로
// 계속 떠있는 단일 Node 프로세스이므로, 아래 모듈 전역 변수가 여러 HTTP
// 요청(시작→폴링 여러 번→다운로드) 사이에서 그대로 유지된다. 인스턴스가
// 여러 개로 수평 확장되는 환경이라면 이 가정이 깨지지만, 현재 Render 무료
// 플랜은 단일 인스턴스이므로 문제 없다.
import AdmZip from "adm-zip";
import fs from "fs";
import os from "os";
import path from "path";
import { adminDb } from "./firebase/admin";
import { getRegionLockStatus } from "./regionLock";
import {
  fetchRoundData,
  groupItemsByRegion,
  buildRegionHtml,
  buildHqHtml,
  injectRegionBookmarksToBuffer,
  regionReportFileName,
  combinedReportFileName,
} from "./reportPdf";
import { htmlToPdfBuffer } from "./reportPdfRender";

type JobStatus = "idle" | "running" | "done" | "error";

type JobState = {
  status: JobStatus;
  total: number;
  completed: number;
  currentLabel: string | null;
  error: string | null;
  zipBuffer: Buffer | null;
};

let job: JobState = {
  status: "idle",
  total: 0,
  completed: 0,
  currentLabel: null,
  error: null,
  zipBuffer: null,
};

// os.freemem()/totalmem()는 컨테이너 안에서도 호스트 전체 메모리를 보여줘
// 실제 컨테이너(cgroup) 한도와 다를 수 있다 — Chromium을 포함한 컨테이너
// 전체 사용량을 보려면 cgroup 파일을 직접 읽어야 한다(v2 우선, 실패 시 v1).
function readCgroupMemory(): { usedMB: number; limitMB: number } | null {
  try {
    const used = parseInt(fs.readFileSync("/sys/fs/cgroup/memory.current", "utf8").trim(), 10);
    const limitRaw = fs.readFileSync("/sys/fs/cgroup/memory.max", "utf8").trim();
    const limit = limitRaw === "max" ? NaN : parseInt(limitRaw, 10);
    return { usedMB: Math.round(used / 1024 / 1024), limitMB: Number.isFinite(limit) ? Math.round(limit / 1024 / 1024) : -1 };
  } catch {
    try {
      const used = parseInt(fs.readFileSync("/sys/fs/cgroup/memory/memory.usage_in_bytes", "utf8").trim(), 10);
      const limit = parseInt(fs.readFileSync("/sys/fs/cgroup/memory/memory.limit_in_bytes", "utf8").trim(), 10);
      return { usedMB: Math.round(used / 1024 / 1024), limitMB: Math.round(limit / 1024 / 1024) };
    } catch {
      return null;
    }
  }
}

export function getJobStatus() {
  const mem = process.memoryUsage();
  return {
    status: job.status,
    total: job.total,
    completed: job.completed,
    currentLabel: job.currentLabel,
    error: job.error,
    // 진단용(임시) — Render 무료플랜 OOM 원인을 실측으로 좁히기 위해 매
    // 폴링 응답에 Node 프로세스 RSS/heap + 컨테이너 전체(cgroup) 사용량을
    // 같이 실어 보낸다. cgroup 쪽엔 Chromium 몫도 포함된다.
    memMB: {
      rss: Math.round(mem.rss / 1024 / 1024),
      heapUsed: Math.round(mem.heapUsed / 1024 / 1024),
      cgroup: readCgroupMemory(),
    },
  };
}

// 활성화 조건(AdminBoard.tsx의 버튼과 동일 기준, 서버에서도 재검증) —
// 전체 지역본부가 "조치결과 입력" 프로세스까지 본사 마감(actionHqClosed=true)
// 완료했을 때만 생성 가능.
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

export function startReportJob() {
  if (job.status === "running") return; // 이미 진행중이면 중복 시작하지 않는다.

  job = { status: "running", total: 0, completed: 0, currentLabel: null, error: null, zipBuffer: null };

  // 의도적으로 await하지 않는다 — route.ts가 이 호출 직후 바로 202 응답을
  // 돌려주고, 실제 생성은 이 Promise가 백그라운드에서 계속 진행한다.
  void runJob();
}

async function runJob() {
  // 완성된 PDF Buffer(지역본부당 약 10MB)를 생성 루프 내내 메모리에 전부
  // 들고 있으면(기존 AdmZip.addFile 방식), 뒤로 갈수록 이미 끝난 PDF들의
  // 누적 버퍼 + 그 시점에 새로 뜨는 Chromium 프로세스 메모리가 겹쳐 Render
  // 무료 플랜(512MB)에서 OOM이 나는 것을 실측으로 확인했다(2026-12-16,
  // region 2~3 부근에서 매번 캐치된 에러 없이 프로세스 자체가 재시작됨).
  // 그래서 생성한 PDF는 즉시 임시 디스크 파일로 내려 메모리에서 비우고,
  // 전체 생성이 끝난 뒤(Chromium이 더 이상 떠있지 않은 시점) 한 번에
  // ZIP으로 묶는다 — 느린 생성 구간의 피크 메모리를 "PDF 1개분"으로 낮춘다.
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bms-report-"));
  try {
    const roundSnap = await adminDb.collection("rounds").where("status", "==", "진행중").limit(1).get();
    if (roundSnap.empty) throw new Error("NO_ACTIVE_ROUND");
    const roundId = roundSnap.docs[0].id;
    const { round, items } = await fetchRoundData(roundId);
    const regionGroups = groupItemsByRegion(items);

    job.total = regionGroups.length + 1; // 지역본부들 + 종합본 1개

    const tmpFiles: Array<{ fileName: string; tmpPath: string }> = [];

    for (const g of regionGroups) {
      job.currentLabel = g.name;
      const html = buildRegionHtml(round, g.name, g.id, g.items);
      const pdfBytes = await htmlToPdfBuffer(html);
      const withBookmarks = await injectRegionBookmarksToBuffer(pdfBytes, [g], { topLevelIsRegion: false });
      const fileName = regionReportFileName(g.name);
      const tmpPath = path.join(tmpDir, `${g.id}.pdf`);
      fs.writeFileSync(tmpPath, withBookmarks);
      tmpFiles.push({ fileName, tmpPath });
      job.completed += 1;
    }

    job.currentLabel = "종합";
    const hqHtml = buildHqHtml(round, regionGroups);
    const hqPdfBytes = await htmlToPdfBuffer(hqHtml);
    const hqWithBookmarks = await injectRegionBookmarksToBuffer(hqPdfBytes, regionGroups);
    const hqTmpPath = path.join(tmpDir, "hq.pdf");
    fs.writeFileSync(hqTmpPath, hqWithBookmarks);
    tmpFiles.push({ fileName: combinedReportFileName(), tmpPath: hqTmpPath });
    job.completed += 1;

    const zip = new AdmZip();
    for (const { fileName, tmpPath } of tmpFiles) {
      zip.addLocalFile(tmpPath, "", fileName);
    }
    job.zipBuffer = zip.toBuffer();
    job.status = "done";
    job.currentLabel = null;
  } catch (e) {
    job.status = "error";
    job.error = e instanceof Error ? e.message : String(e);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export function takeReportZip(): Buffer | null {
  return job.status === "done" ? job.zipBuffer : null;
}
