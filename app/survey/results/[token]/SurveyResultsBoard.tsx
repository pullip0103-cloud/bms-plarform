"use client";

import { useEffect, useMemo, useState } from "react";
import { CHOICE_QUESTIONS, type ChoiceQuestion, type SurveyRole } from "@/lib/surveyQuestions";

type SurveyResponse = {
  id: string;
  role: SurveyRole;
  regionId: string | null;
  regionName: string | null;
  branchId: string | null;
  branchName: string | null;
  q2Pain: string[];
  q2PainOther: string | null;
  q3Pain: string[];
  q3PainOther: string | null;
  q4Pros: string[];
  q4ProsOther: string | null;
  q5Pros: string[];
  q5ProsOther: string | null;
  q6Improvement: string | null;
  createdAt: string | null;
};

const REGION_COLOR = "#2563eb"; // blue-600
const BRANCH_COLOR = "#16a34a"; // green-600

const POLL_INTERVAL_MS = 15000;
const FLAGGED_STORAGE_KEY = "bmsSurveyFlaggedQ6";

// 응답에 소속 정보가 없으면(과거 익명 응답) "소속 정보 없음"으로 표시한다.
function formatLocation(r: SurveyResponse): string {
  if (!r.regionName) return "소속 정보 없음";
  return r.branchName ? `${r.regionName} · ${r.branchName}` : r.regionName;
}

function buildChartData(question: ChoiceQuestion, responses: SurveyResponse[]) {
  const relevant = responses.filter((r) => r.role === question.role);
  const rows = question.options.map((opt) => ({
    code: opt.code,
    label: opt.label,
    count: relevant.filter((r) => (r[question.id] as string[]).includes(opt.code)).length,
  }));
  // 응답수 내림차순 — 가장 많이 선택된 항목이 가장 위로 와서 한눈에 "제일 큰
  // 불편/장점"을 바로 읽을 수 있게 한다. 동률이면 보기 순서(A/B/C...) 유지.
  return rows.sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
}

// 전체 텍스트를 그대로 보여주는 가로 막대 — 라벨을 막대 위에 줄바꿈 허용으로
// 두고, 막대 길이는 응답자 대비 비율(%)로 그린다(복수응답이라 합이 100%를
// 넘을 수 있음 — 그래서 "전체 응답자 중 선택 비율"이라고 분명히 밝힌다).
function QuestionChart({
  question,
  responses,
  color,
}: {
  question: ChoiceQuestion;
  responses: SurveyResponse[];
  color: string;
}) {
  const data = useMemo(() => buildChartData(question, responses), [question, responses]);
  const respondentCount = responses.filter((r) => r.role === question.role).length;
  const maxCount = Math.max(1, ...data.map((d) => d.count));

  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm font-bold text-gray-800 leading-snug">{question.title}</p>
        <p className="text-xs text-gray-400 mt-0.5">
          응답자 {respondentCount}명 · 복수 응답 가능(비율은 응답자 대비 선택 비율)
        </p>
      </div>
      <div className="space-y-2.5">
        {data.map((d) => {
          const pct = respondentCount > 0 ? Math.round((d.count / respondentCount) * 100) : 0;
          const barPct = Math.max(2, (d.count / maxCount) * 100);
          return (
            <div key={d.code} className="space-y-1">
              <div className="flex items-start gap-2 text-sm text-gray-800">
                <span
                  className="shrink-0 inline-flex items-center justify-center w-5 h-5 rounded-full text-[11px] font-bold text-white mt-0.5"
                  style={{ backgroundColor: color }}
                >
                  {d.code}
                </span>
                <span className="leading-snug">{d.label}</span>
              </div>
              <div className="flex items-center gap-2 pl-7">
                <div className="flex-1 h-3 rounded-full bg-gray-100 overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${barPct}%`, backgroundColor: color }}
                  />
                </div>
                <span className="shrink-0 text-xs font-bold text-gray-700 w-16 text-right">
                  {d.count}명 ({pct}%)
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function OtherAnswersList({ question, responses }: { question: ChoiceQuestion; responses: SurveyResponse[] }) {
  const otherKey = (question.id + "Other") as keyof SurveyResponse;
  const answers = responses
    .filter((r) => r.role === question.role && r[otherKey])
    .map((r) => ({ text: r[otherKey] as string, location: formatLocation(r) }));
  if (answers.length === 0) return null;
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-gray-500">기타 응답 ({answers.length}건)</p>
      <ul className="text-sm text-gray-700 space-y-1 list-disc list-inside">
        {answers.map((a, i) => (
          <li key={i}>
            <span className="text-gray-400">[{a.location}]</span> {a.text}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function SurveyResultsBoard({ token }: { token: string }) {
  const [responses, setResponses] = useState<SurveyResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  // 나중에 인터뷰할 곳을 추려두기 위한 개인용 체크 표시 — 서버에 저장하지
  // 않고 이 브라우저의 localStorage에만 남긴다(surveyTestGate.ts의 로컬
  // 플래그 패턴과 동일). 체크된 응답 id는 새로고침/폴링에도 유지된다.
  const [flagged, setFlagged] = useState<Set<string>>(new Set());
  // 체크해둔 의견만 걸러서 보기 — 나중에 인터뷰 대상을 다시 훑어볼 때 씀.
  const [showFlaggedOnly, setShowFlaggedOnly] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(FLAGGED_STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 마운트 시 localStorage에서 1회 복원
      if (raw) setFlagged(new Set(JSON.parse(raw)));
    } catch {
      // 저장된 값이 깨져 있어도 빈 상태로 시작하면 그만이라 무시한다.
    }
  }, []);

  function toggleFlag(id: string) {
    setFlagged((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      window.localStorage.setItem(FLAGGED_STORAGE_KEY, JSON.stringify(Array.from(next)));
      return next;
    });
  }

  async function load() {
    setRefreshing(true);
    try {
      const res = await fetch(`/api/survey/results?token=${encodeURIComponent(token)}`);
      if (!res.ok) return;
      const data = await res.json();
      setResponses(data.responses);
      setLastUpdated(new Date());
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 마운트 시 최초 1회 데이터를 불러와야 함
    load();
    const interval = setInterval(load, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- token은 마운트 후 변하지 않음
  }, []);

  const regionResponses = responses.filter((r) => r.role === "지역본부");
  const branchResponses = responses.filter((r) => r.role === "지점/대리점");
  const regionQuestions = CHOICE_QUESTIONS.filter((q) => q.role === "지역본부");
  const branchQuestions = CHOICE_QUESTIONS.filter((q) => q.role === "지점/대리점");

  const q6AnswersAll = responses
    .filter((r) => r.q6Improvement)
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  const q6Answers = showFlaggedOnly ? q6AnswersAll.filter((r) => flagged.has(r.id)) : q6AnswersAll;

  if (loading) {
    return <div className="min-h-screen bg-gray-50 flex items-center justify-center text-gray-400">불러오는 중...</div>;
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b px-6 py-4 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold">전수조사 플랫폼 개선 설문 결과</h1>
          <p className="text-sm text-gray-500">
            {lastUpdated ? `마지막 갱신: ${lastUpdated.toLocaleTimeString("ko-KR")}` : ""}
          </p>
        </div>
        <button
          onClick={load}
          disabled={refreshing}
          className="bg-gray-900 text-white rounded px-4 py-2 text-sm disabled:opacity-60"
        >
          {refreshing ? "새로고침 중..." : "새로고침"}
        </button>
      </header>

      <main className="px-6 py-4 space-y-6 max-w-5xl">
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-white border rounded-lg p-4">
            <p className="text-sm text-gray-500">전체 응답</p>
            <p className="text-2xl font-bold">{responses.length}건</p>
          </div>
          <div className="bg-white border rounded-lg p-4">
            <p className="text-sm text-gray-500" style={{ color: REGION_COLOR }}>
              지역본부
            </p>
            <p className="text-2xl font-bold">{regionResponses.length}건</p>
          </div>
          <div className="bg-white border rounded-lg p-4">
            <p className="text-sm text-gray-500" style={{ color: BRANCH_COLOR }}>
              지점/대리점
            </p>
            <p className="text-2xl font-bold">{branchResponses.length}건</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <section className="bg-white border rounded-lg p-4 space-y-5">
            <h2 className="font-bold" style={{ color: REGION_COLOR }}>
              지역본부 응답
            </h2>
            {regionQuestions.map((q) => (
              <div key={q.id} className="space-y-2">
                <QuestionChart question={q} responses={responses} color={REGION_COLOR} />
                <OtherAnswersList question={q} responses={responses} />
              </div>
            ))}
            {regionResponses.length === 0 && <p className="text-sm text-gray-400">아직 응답이 없습니다.</p>}
          </section>

          <section className="bg-white border rounded-lg p-4 space-y-5">
            <h2 className="font-bold" style={{ color: BRANCH_COLOR }}>
              지점/대리점 응답
            </h2>
            {branchQuestions.map((q) => (
              <div key={q.id} className="space-y-2">
                <QuestionChart question={q} responses={responses} color={BRANCH_COLOR} />
                <OtherAnswersList question={q} responses={responses} />
              </div>
            ))}
            {branchResponses.length === 0 && <p className="text-sm text-gray-400">아직 응답이 없습니다.</p>}
          </section>
        </div>

        <section className="bg-white border rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">
              공통 개선의견 ({q6Answers.length}건{showFlaggedOnly ? ` / 전체 ${q6AnswersAll.length}건` : ""})
            </h2>
            <button
              onClick={() => setShowFlaggedOnly((v) => !v)}
              className={`text-xs font-medium px-3 py-1.5 rounded border ${
                showFlaggedOnly
                  ? "bg-red-600 text-white border-red-600"
                  : "bg-white text-gray-600 border-gray-300"
              }`}
            >
              체크한 항목만 보기
            </button>
          </div>
          <div className="max-h-[32rem] overflow-y-auto border rounded">
            {q6Answers.length === 0 ? (
              <p className="text-sm text-gray-400 p-4">
                {showFlaggedOnly ? "체크된 의견이 없습니다." : "아직 의견이 없습니다."}
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-gray-50 sticky top-0">
                  <tr>
                    <th className="text-center px-3 py-2 w-10">체크</th>
                    <th className="text-left px-3 py-2 w-24">소속</th>
                    <th className="text-left px-3 py-2 w-40">세부 소속</th>
                    <th className="text-left px-3 py-2">의견</th>
                  </tr>
                </thead>
                <tbody>
                  {q6Answers.map((r) => {
                    const isFlagged = flagged.has(r.id);
                    return (
                      <tr key={r.id} className="border-t align-top">
                        <td className="px-3 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={isFlagged}
                            onChange={() => toggleFlag(r.id)}
                            className="w-4 h-4"
                          />
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span
                            className="inline-block text-xs font-medium px-2 py-1 rounded"
                            style={{
                              backgroundColor: r.role === "지역본부" ? "#dbeafe" : "#dcfce7",
                              color: r.role === "지역본부" ? REGION_COLOR : BRANCH_COLOR,
                            }}
                          >
                            {r.role}
                          </span>
                        </td>
                        <td
                          className={`px-3 py-2 ${isFlagged ? "font-bold text-red-600" : "text-gray-500"}`}
                        >
                          {formatLocation(r)}
                        </td>
                        <td className={`px-3 py-2 ${isFlagged ? "font-bold text-red-600" : ""}`}>
                          {r.q6Improvement}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
