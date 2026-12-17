// 본사 "리포트 다운로드" 버튼이 GitHub Actions 워크플로우
// (.github/workflows/generate-report.yml)를 원격으로 실행시키고 상태를
// 확인/결과물을 받아오기 위한 PAT 인증 GitHub REST API 헬퍼. Render
// 무료플랜은 Chromium PDF 렌더링을 감당할 메모리가 부족해(2026-12-17
// 확인), 무거운 생성 작업 자체를 메모리 넉넉한 GitHub Actions 러너로
// 옮긴 결과 생긴 모듈이다.
import AdmZip from "adm-zip";

const GITHUB_API = "https://api.github.com";

function repoAndToken() {
  const repo = process.env.GITHUB_REPO;
  const token = process.env.GITHUB_PAT;
  if (!repo || !token) throw new Error("GITHUB_REPO/GITHUB_PAT 환경변수가 설정되지 않았습니다.");
  return { repo, token };
}

function authHeaders(token: string) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

const WORKFLOW_FILE = "generate-report.yml";

// workflow_dispatch로 워크플로우를 시작시킨다. 이 호출 자체는 run id를
// 돌려주지 않으므로(GitHub API의 알려진 한계), 트리거 직전 시각을 함께
// 반환해 호출자가 findLatestRun()으로 "그 이후 생성된 run"을 찾게 한다.
export async function dispatchReportWorkflow(): Promise<{ dispatchedAt: string }> {
  const { repo, token } = repoAndToken();
  const dispatchedAt = new Date().toISOString();
  const res = await fetch(`${GITHUB_API}/repos/${repo}/actions/workflows/${WORKFLOW_FILE}/dispatches`, {
    method: "POST",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ ref: "master" }),
  });
  if (!res.ok) {
    throw new Error(`workflow_dispatch 실패: ${res.status} ${await res.text()}`);
  }
  return { dispatchedAt };
}

// dispatch 이후 생성된 run 중 가장 최근 것을 찾는다 — GitHub가 run을
// 실제로 큐에 등록하기까지 수 초 지연이 있을 수 있어, 호출자가 못 찾으면
// 잠시 후 재시도해야 한다(없으면 null).
export async function findLatestRun(afterIso: string): Promise<{ id: number; status: string; conclusion: string | null } | null> {
  const { repo, token } = repoAndToken();
  const res = await fetch(
    `${GITHUB_API}/repos/${repo}/actions/workflows/${WORKFLOW_FILE}/runs?event=workflow_dispatch&per_page=5`,
    { headers: authHeaders(token) }
  );
  if (!res.ok) throw new Error(`run 목록 조회 실패: ${res.status} ${await res.text()}`);
  const data = (await res.json()) as { workflow_runs: Array<{ id: number; status: string; conclusion: string | null; created_at: string }> };
  const after = new Date(afterIso).getTime();
  const candidates = data.workflow_runs.filter((r) => new Date(r.created_at).getTime() >= after - 5000);
  if (candidates.length === 0) return null;
  const latest = candidates.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0];
  return { id: latest.id, status: latest.status, conclusion: latest.conclusion };
}

export async function getRunStatus(runId: number): Promise<{ status: string; conclusion: string | null }> {
  const { repo, token } = repoAndToken();
  const res = await fetch(`${GITHUB_API}/repos/${repo}/actions/runs/${runId}`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error(`run 상태 조회 실패: ${res.status} ${await res.text()}`);
  const data = (await res.json()) as { status: string; conclusion: string | null };
  return { status: data.status, conclusion: data.conclusion };
}

// 완료된 run의 "report-zip" 아티팩트를 받아 Buffer로 반환한다.
// GitHub Actions 아티팩트 다운로드는 항상 바깥에 자체 ZIP 컨테이너를
// 한 겹 더 씌운다(업로드한 파일이 이미 report.zip이어도 마찬가지) —
// 그 바깥 ZIP을 한 번 열어 안에 있는 report.zip 내용만 꺼내 반환한다.
export async function downloadReportArtifact(runId: number): Promise<Buffer> {
  const { repo, token } = repoAndToken();
  const listRes = await fetch(`${GITHUB_API}/repos/${repo}/actions/runs/${runId}/artifacts`, {
    headers: authHeaders(token),
  });
  if (!listRes.ok) throw new Error(`아티팩트 목록 조회 실패: ${listRes.status} ${await listRes.text()}`);
  const listData = (await listRes.json()) as { artifacts: Array<{ id: number; name: string }> };
  const artifact = listData.artifacts.find((a) => a.name === "report-zip");
  if (!artifact) throw new Error("report-zip 아티팩트를 찾을 수 없습니다.");

  const downloadRes = await fetch(`${GITHUB_API}/repos/${repo}/actions/artifacts/${artifact.id}/zip`, {
    headers: authHeaders(token),
    redirect: "follow",
  });
  if (!downloadRes.ok) throw new Error(`아티팩트 다운로드 실패: ${downloadRes.status}`);
  const outerZipBytes = Buffer.from(await downloadRes.arrayBuffer());

  const outerZip = new AdmZip(outerZipBytes);
  const innerEntry = outerZip.getEntry("report.zip");
  if (!innerEntry) throw new Error("아티팩트 안에서 report.zip을 찾을 수 없습니다.");
  return innerEntry.getData();
}
