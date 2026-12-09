// 설문 결과 대시보드는 로그인 없이 URL 자체가 접근 권한이 되는 이 앱의
// 기존 방식(regionId/branchId와 동일)을 그대로 따른다. 추측 불가능한
// 토큰을 URL 경로에 넣어 아는 사람만 /survey/results/{토큰}으로 들어올
// 수 있게 한다. 설문 제출 화면(/survey)은 누구나 열 수 있어야 하므로
// 토큰이 없다.
export const SURVEY_RESULTS_TOKEN = "CSiTh-z9tadEM3mUnQgxj-299eoLMaYu";
