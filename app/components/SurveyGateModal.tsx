"use client";

// [TEST ONLY] 설문조사 미참여 상태에서 조치결과 마감을 시도했을 때 띄우는 안내
// 팝업 — lib/surveyTestGate.ts 참고, 실제 라운드 전환 시 이 파일도 함께 삭제.
import { TACTILE_BUTTON } from "@/lib/tactileButton";
import { SURVEY_TEST_URL } from "@/lib/surveyTestGate";

export default function SurveyGateModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 text-center">
        <p className="text-lg font-bold">설문조사 참여 후 마감 버튼을 눌러주세요</p>
        <p className="text-sm text-gray-500">
          시범 운영 개선을 위한 짧은 설문조사입니다. 참여 후 다시 마감 버튼을 눌러주세요.
        </p>
        <div className="flex flex-col gap-2 pt-1">
          <a
            href={SURVEY_TEST_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClose}
            className={`${TACTILE_BUTTON} bg-red-600 text-white py-3 text-base`}
          >
            설문조사 참여하기
          </a>
          <button
            onClick={onClose}
            className={`${TACTILE_BUTTON} bg-white border text-gray-700 py-3 text-base`}
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
