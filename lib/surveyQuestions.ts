// 전수조사 플랫폼 개선 설문 문항 정의. 폼(SurveyForm)과 결과 대시보드
// (SurveyResultsBoard)가 같은 라벨을 쓰도록 여기 한 곳에서만 정의한다.

export type SurveyRole = "지역본부" | "지점/대리점";

export type ChoiceOption = {
  code: string;
  label: string;
  hasOther?: boolean;
};

export type ChoiceQuestion = {
  id: "q2Pain" | "q3Pain" | "q4Pros" | "q5Pros";
  role: SurveyRole;
  title: string;
  options: ChoiceOption[];
};

export const INTRO_TEXT =
  "본 설문조사는 매년 2월, 7월에 진행하는 Post-BMS 평가 대비 전국 제작물 전수조사 프로세스와 관련하여, 기존의 불편한 프로세스를 개선하기 위함입니다. 설문조사를 통한 현장의 의견을 솔직히 답변해주시기를 부탁 드립니다. (설문 참여시 소속(지역본부/지점·대리점)만 식별되며, 응답 내용은 프로젝트 담당자만 확인합니다)";

export const CHOICE_QUESTIONS: ChoiceQuestion[] = [
  {
    id: "q2Pain",
    role: "지점/대리점",
    title:
      "(지점/대리점 직원 대상) 기존의 방식인 '제작물 사진 촬영 - ppt 작성 - 조치코드를 통해 조치결과 사진 재촬영 - ppt 작성 후 재송부' 과정에서 가장 불편했던 점은 무엇이었나요? (복수 응답 가능)",
    options: [
      { code: "A", label: "휴대폰 촬영 후 컴퓨터로 사진을 옮기는 과정" },
      { code: "B", label: "사진을 ppt로 작성하는 과정" },
      { code: "C", label: "작성한 ppt를 소속 지역본부로 송부하는 과정" },
      { code: "D", label: "ppt로 수령한 조치코드를 일일히 보며 조치해야 했던 과정" },
      { code: "E", label: "기타", hasOther: true },
    ],
  },
  {
    id: "q3Pain",
    role: "지역본부",
    title:
      "(지역본부 직원 대상) 기존의 방식인 '지점/대리점 제작물 ppt 수합 - 본사 송부 - 조치코드 배포 시 지점/대리점 조치결과 사진 ppt 재수합 - 본사 재송부' 과정에서 가장 불편했던 점은 무엇이었나요? (복수 응답 가능)",
    options: [
      { code: "A", label: "지점/대리점의 ppt를 하나의 파일로 수합하는 것" },
      { code: "B", label: "지점/대리점의 제작물 ppt 수합, 또는 조치결과 현황 등을 볼수 없었던 점" },
      { code: "C", label: "기타", hasOther: true },
    ],
  },
  {
    id: "q4Pros",
    role: "지점/대리점",
    title:
      "(지점/대리점 직원 대상) 이번 전수조사 플랫폼을 통한 시범 운영에서 느꼈던 장점은 무엇인가요? (복수 응답 가능)",
    options: [
      { code: "A", label: "휴대폰에서 사진을 찍고 바로 등록할 수 있다." },
      { code: "B", label: "ppt 작성을 안해도 된다." },
      { code: "C", label: "지역본부 송부를 메일로 안해도 된다." },
      { code: "D", label: "기타", hasOther: true },
    ],
  },
  {
    id: "q5Pros",
    role: "지역본부",
    title:
      "(지역본부 직원 대상) 이번 전수조사 플랫폼을 통한 시범 운영에서 느꼈던 장점은 무엇인가요? (복수 응답 가능)",
    options: [
      { code: "A", label: "지점/대리점 파일을 수합하는 과정이 없다." },
      { code: "B", label: "지점/대리점의 제작물 전송 및 조치결과 현황을 실시간으로 확인 할 수 있다." },
      { code: "C", label: "기타", hasOther: true },
    ],
  },
];

export const Q6_TITLE =
  "지역본부 및 지점/대리점의 입장에서 이번 전수조사 플랫폼 시범운영 시 느끼셨던 개선점을 편히 말씀해주세요.";

export type SurveyResponseInput = {
  role: SurveyRole;
  regionId: string;
  regionName: string;
  branchId?: string | null;
  branchName?: string | null;
  q2Pain?: string[];
  q2PainOther?: string | null;
  q3Pain?: string[];
  q3PainOther?: string | null;
  q4Pros?: string[];
  q4ProsOther?: string | null;
  q5Pros?: string[];
  q5ProsOther?: string | null;
  q6Improvement?: string | null;
};
