// [TEST ONLY] 2026년 하반기 테스트 라운드에서만 쓰는 설문조사 강제 참여 게이트.
// 설문조사에 참여해야만 조치결과 마감 버튼을 누를 수 있게 하는 임시 장치 —
// 실제 라운드로 전환할 때는 이 파일과, 이 파일을 참조하는
// app/s/[regionId]/[branchId]/BranchClient.tsx, app/r/[regionId]/RegionBoard.tsx,
// app/survey/SurveyForm.tsx의 관련 블록을 함께 삭제할 것.

// [TEST ONLY] 설문조사 화면 경로 — 운영 도메인 기준 절대경로 불필요, 상대경로로 연결.
export const SURVEY_TEST_URL = "/survey";

const SURVEY_TEST_GATE_KEY = "bmsSurveyTestParticipated";

export function hasParticipatedInSurveyTest(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(SURVEY_TEST_GATE_KEY) === "1";
}

export function markSurveyTestParticipated(): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(SURVEY_TEST_GATE_KEY, "1");
}
