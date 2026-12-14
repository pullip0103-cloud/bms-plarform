// [TEST ONLY] 2026년 하반기 테스트 라운드에서만 쓰는 설문조사 강제 참여 게이트.
// 설문조사에 참여해야만 조치결과 마감 버튼을 누를 수 있게 하는 임시 장치 —
// 실제 라운드로 전환할 때는 이 파일과, 이 파일을 참조하는
// app/s/[regionId]/[branchId]/BranchClient.tsx, app/r/[regionId]/RegionBoard.tsx,
// app/survey/SurveyForm.tsx의 관련 블록을 함께 삭제할 것.

// [TEST ONLY] 설문조사 화면 경로 — 운영 도메인 기준 절대경로 불필요, 상대경로로 연결.
export const SURVEY_TEST_URL = "/survey";

// [TEST ONLY] 호출부(지점/지역본부 화면)가 쥐고 있는 소속 정보를 설문조사
// 링크에 쿼리스트링으로 실어 보낸다 — SurveyForm이 이 파라미터 이름
// (regionId/regionName/branchId/branchName)을 그대로 읽어 자동 프리필한다.
// 이 쿼리 스키마 자체는 영구 기능(소속 식별 설문)의 계약이므로, 이 파일이
// 나중에 삭제되더라도 호출부에서 같은 이름으로 쿼리를 만들도록 유지할 것.
export function buildSurveyTestLink(params: {
  regionId: string;
  regionName: string;
  branchId?: string;
  branchName?: string;
}): string {
  const qs = new URLSearchParams({ regionId: params.regionId, regionName: params.regionName });
  if (params.branchId) qs.set("branchId", params.branchId);
  if (params.branchName) qs.set("branchName", params.branchName);
  return `${SURVEY_TEST_URL}?${qs.toString()}`;
}

const SURVEY_TEST_GATE_KEY = "bmsSurveyTestParticipated";

export function hasParticipatedInSurveyTest(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(SURVEY_TEST_GATE_KEY) === "1";
}

export function markSurveyTestParticipated(): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(SURVEY_TEST_GATE_KEY, "1");
}
