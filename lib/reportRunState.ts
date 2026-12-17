// "리포트 다운로드" 버튼이 트리거한 GitHub Actions workflow run의 id를
// 서버 메모리에 들고 있는다 — 이전 Render 자체 생성 방식(lib/reportJob.ts,
// 삭제됨)의 모듈 스코프 job 상태와 같은 패턴. 여러 명이 동시에 누르는
// 상황은 가정하지 않는다(본사 소수 인원만 접근, 기존 방식도 동일 전제).
let currentRunId: number | null = null;

export function setCurrentRunId(runId: number) {
  currentRunId = runId;
}

export function getCurrentRunId(): number | null {
  return currentRunId;
}
