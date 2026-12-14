"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { TACTILE_BUTTON } from "@/lib/tactileButton";
import ScreenBadge from "@/app/components/ScreenBadge";
import {
  CHOICE_QUESTIONS,
  INTRO_TEXT,
  Q6_TITLE,
  type ChoiceQuestion,
  type SurveyRole,
} from "@/lib/surveyQuestions";
import { markSurveyTestParticipated } from "@/lib/surveyTestGate";

type ChoiceState = Record<ChoiceQuestion["id"], string[]>;
type OtherState = Record<ChoiceQuestion["id"], string>;

const EMPTY_CHOICES: ChoiceState = { q2Pain: [], q3Pain: [], q4Pros: [], q5Pros: [] };
const EMPTY_OTHERS: OtherState = { q2Pain: "", q3Pain: "", q4Pros: "", q5Pros: "" };

type Region = { id: string; name: string };
type Branch = { id: string; name: string; branchType: string };

export default function SurveyForm({
  initialRegionId,
  initialRegionName,
  initialBranchId,
  initialBranchName,
}: {
  initialRegionId: string | null;
  initialRegionName: string | null;
  initialBranchId: string | null;
  initialBranchName: string | null;
}) {
  // 링크로 넘어온 소속 정보가 있으면 역할도 그에 맞춰 자동 선택한다 —
  // branchId가 있으면 지점/대리점, regionId만 있으면 지역본부. 둘 다
  // 없으면(설문 링크를 쿼리 없이 직접 연 경우) null로 두고 아래 드롭다운에서
  // 수동으로 고르게 한다.
  const [role, setRole] = useState<SurveyRole | null>(
    initialBranchId ? "지점/대리점" : initialRegionId ? "지역본부" : null
  );
  const [regions, setRegions] = useState<Region[]>([]);
  const [regionId, setRegionId] = useState<string>(initialRegionId ?? "");
  const [regionName, setRegionName] = useState<string>(initialRegionName ?? "");
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState<string>(initialBranchId ?? "");
  const [branchName, setBranchName] = useState<string>(initialBranchName ?? "");
  const [choices, setChoices] = useState<ChoiceState>(EMPTY_CHOICES);
  const [others, setOthers] = useState<OtherState>(EMPTY_OTHERS);
  const [q6, setQ6] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    fetch("/api/hq/regions")
      .then((res) => res.json())
      .then((data) => setRegions(data.regions ?? []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!regionId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 지역본부 선택 해제 시 지점 목록 초기화
      setBranches([]);
      return;
    }
    fetch(`/api/branch/regions/${regionId}/branches`)
      .then((res) => res.json())
      .then((data) => setBranches(data.branches ?? []))
      .catch(() => {});
  }, [regionId]);

  function toggleOption(questionId: ChoiceQuestion["id"], code: string) {
    setChoices((prev) => {
      const current = prev[questionId];
      const next = current.includes(code)
        ? current.filter((c) => c !== code)
        : [...current, code];
      return { ...prev, [questionId]: next };
    });
  }

  async function submit() {
    if (!role) return;
    if (!regionId) {
      alert("소속 지역본부를 선택해주세요.");
      return;
    }
    if (role === "지점/대리점" && !branchId) {
      alert("소속 지점/대리점을 선택해주세요.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/survey", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role,
          regionId,
          regionName,
          branchId: role === "지점/대리점" ? branchId : null,
          branchName: role === "지점/대리점" ? branchName : null,
          q2Pain: choices.q2Pain,
          q2PainOther: others.q2Pain,
          q3Pain: choices.q3Pain,
          q3PainOther: others.q3Pain,
          q4Pros: choices.q4Pros,
          q4ProsOther: others.q4Pros,
          q5Pros: choices.q5Pros,
          q5ProsOther: others.q5Pros,
          q6Improvement: q6,
        }),
      });
      if (!res.ok) {
        alert("제출에 실패했습니다. 다시 시도해주세요.");
        return;
      }
      markSurveyTestParticipated();
      setDone(true);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="min-h-screen bg-gray-50">
        <ScreenBadge label="설문조사" />
        <div className="px-4 py-16 text-center space-y-3">
          <p className="text-2xl font-bold">제출해주셔서 감사합니다</p>
          <p className="text-base text-gray-500">현장의 소중한 의견은 다음 라운드 개선에 반영하겠습니다.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <ScreenBadge label="설문조사" />
      <main className="max-w-2xl mx-auto px-4 py-6 space-y-6">
        <div className="space-y-4">
          <h1 className="text-xl font-bold">전수조사 플랫폼 개선 설문조사</h1>
          <p className="text-base text-gray-700 leading-relaxed">{INTRO_TEXT}</p>
          <p className="text-sm font-bold text-gray-800 text-center pt-2">
            Post BMS 전수조사 플랫폼(시범 운영 중)
          </p>
          <div className="flex flex-col md:flex-row items-center justify-center gap-6 pt-1">
            <div className="flex flex-col items-center gap-2">
              <div className="bg-[#1c1c1c] rounded-[22px] p-2 shadow-xl w-[120px]">
                <div className="rounded-[15px] overflow-hidden bg-white">
                  <Image
                    src="/survey/branch-example.png"
                    alt="지점/대리점용 화면 예시"
                    width={390}
                    height={844}
                    className="w-full h-auto"
                  />
                </div>
              </div>
              <p className="text-sm text-center text-gray-500 font-medium">지점/대리점용</p>
            </div>
            <div className="flex flex-col items-center gap-2 w-full md:w-auto">
              <div className="bg-[#1c1c1c] rounded-xl overflow-hidden shadow-xl border border-black/20 w-full max-w-[300px]">
                <div className="flex gap-1.5 px-3 py-2 bg-[#262626]">
                  <span className="w-2 h-2 rounded-full bg-[#4a4a4a]" />
                  <span className="w-2 h-2 rounded-full bg-[#4a4a4a]" />
                  <span className="w-2 h-2 rounded-full bg-[#4a4a4a]" />
                </div>
                <Image
                  src="/survey/region-example.png"
                  alt="지역본부용 화면 예시"
                  width={1200}
                  height={700}
                  className="w-full h-auto"
                />
              </div>
              <p className="text-sm text-center text-gray-500 font-medium">지역본부용</p>
            </div>
          </div>
        </div>

        <section className="bg-white border rounded-lg p-4 space-y-3">
          <p className="text-base font-bold">1. 본인 소속을 선택해주세요.</p>
          <div className="flex rounded-lg border overflow-hidden text-base font-medium">
            <button
              type="button"
              onClick={() => setRole("지역본부")}
              className={`flex-1 px-3 py-3 ${role === "지역본부" ? "bg-gray-900 text-white" : "bg-white text-gray-600"}`}
            >
              가. 지역본부 직원
            </button>
            <button
              type="button"
              onClick={() => setRole("지점/대리점")}
              className={`flex-1 px-3 py-3 ${role === "지점/대리점" ? "bg-gray-900 text-white" : "bg-white text-gray-600"}`}
            >
              나. 지점/대리점 직원
            </button>
          </div>

          <div className={`grid gap-2 ${role === "지점/대리점" ? "grid-cols-2" : "grid-cols-1"}`}>
            <select
              value={regionId}
              onChange={(e) => {
                const selected = regions.find((r) => r.id === e.target.value);
                setRegionId(e.target.value);
                setRegionName(selected?.name ?? "");
                setBranchId("");
                setBranchName("");
              }}
              disabled={role === null}
              className="w-full border rounded-lg py-2.5 px-3 text-base disabled:bg-gray-50 disabled:text-gray-400"
            >
              <option value="">소속 지역본부 선택</option>
              {regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            {role === "지점/대리점" && (
              <select
                value={branchId}
                onChange={(e) => {
                  const selected = branches.find((b) => b.id === e.target.value);
                  setBranchId(e.target.value);
                  setBranchName(selected?.name ?? "");
                }}
                disabled={!regionId}
                className="w-full border rounded-lg py-2.5 px-3 text-base disabled:bg-gray-50 disabled:text-gray-400"
              >
                <option value="">소속 지점/대리점 선택</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.branchType})
                  </option>
                ))}
              </select>
            )}
          </div>
        </section>

        {CHOICE_QUESTIONS.map((q, idx) => {
          const applicable = role === q.role;
          const disabled = role === null || !applicable;
          return (
            <section
              key={q.id}
              className={`bg-white border rounded-lg p-4 space-y-3 ${disabled ? "opacity-50" : ""}`}
            >
              <p className={`text-base font-bold ${disabled ? "text-gray-400" : ""}`}>
                {idx + 2}. {q.title}
              </p>
              {role !== null && !applicable && (
                <p className="text-sm text-gray-400">해당 소속 응답 항목이 아닙니다.</p>
              )}
              <div className={`space-y-2 ${disabled ? "pointer-events-none" : ""}`}>
                {q.options.map((opt) => (
                  <label
                    key={opt.code}
                    className={`flex items-center gap-2 text-base ${disabled ? "text-gray-400" : "text-gray-800"}`}
                  >
                    <input
                      type="checkbox"
                      checked={choices[q.id].includes(opt.code)}
                      onChange={() => toggleOption(q.id, opt.code)}
                      disabled={disabled}
                      className="w-5 h-5"
                    />
                    {opt.label}
                  </label>
                ))}
                {choices[q.id].includes(q.options.find((o) => o.hasOther)?.code ?? "") && (
                  <input
                    value={others[q.id]}
                    onChange={(e) => setOthers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                    disabled={disabled}
                    placeholder="기타 의견을 입력해주세요"
                    className="w-full border rounded-lg py-2.5 px-3 text-base disabled:bg-gray-50"
                  />
                )}
              </div>
            </section>
          );
        })}

        <section className={`bg-white border rounded-lg p-4 space-y-3 ${role === null ? "opacity-50" : ""}`}>
          <p className={`text-base font-bold ${role === null ? "text-gray-400" : ""}`}>6. {Q6_TITLE}</p>
          <textarea
            value={q6}
            onChange={(e) => setQ6(e.target.value)}
            disabled={role === null}
            placeholder="편하게 의견을 남겨주세요"
            rows={4}
            className="w-full border rounded-lg py-2.5 px-3 text-base disabled:bg-gray-50"
          />
        </section>

        <button
          onClick={submit}
          disabled={!role || busy}
          className={`${TACTILE_BUTTON} w-full bg-blue-600 text-white py-3.5 text-base disabled:opacity-50`}
        >
          {busy ? "제출 중..." : "제출하기"}
        </button>
      </main>
    </div>
  );
}
