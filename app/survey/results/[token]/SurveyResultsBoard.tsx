"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CHOICE_QUESTIONS, type ChoiceQuestion, type SurveyRole } from "@/lib/surveyQuestions";

type SurveyResponse = {
  id: string;
  role: SurveyRole;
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

function buildChartData(question: ChoiceQuestion, responses: SurveyResponse[]) {
  const relevant = responses.filter((r) => r.role === question.role);
  return question.options.map((opt) => ({
    code: opt.code,
    label: opt.label.length > 16 ? opt.label.slice(0, 16) + "…" : opt.label,
    fullLabel: opt.label,
    count: relevant.filter((r) => (r[question.id] as string[]).includes(opt.code)).length,
  }));
}

function QuestionChart({ question, responses, color }: { question: ChoiceQuestion; responses: SurveyResponse[]; color: string }) {
  const data = useMemo(() => buildChartData(question, responses), [question, responses]);
  const respondentCount = responses.filter((r) => r.role === question.role).length;

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-gray-700">{question.title}</p>
      <p className="text-xs text-gray-400">응답자 {respondentCount}명 (복수 응답 가능)</p>
      <div style={{ width: "100%", height: Math.max(120, data.length * 48) }}>
        <ResponsiveContainer>
          <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e5e7eb" />
            <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} stroke="#9ca3af" />
            <YAxis
              type="category"
              dataKey="label"
              width={140}
              tick={{ fontSize: 11 }}
              stroke="#9ca3af"
            />
            <Tooltip
              formatter={(value) => [`${value}명`, "응답수"]}
              labelFormatter={(_, payload) => payload?.[0]?.payload?.fullLabel ?? ""}
            />
            <Bar dataKey="count" radius={[0, 4, 4, 0]} isAnimationActive={false}>
              {data.map((d) => (
                <Cell key={d.code} fill={color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function OtherAnswersList({ question, responses }: { question: ChoiceQuestion; responses: SurveyResponse[] }) {
  const otherKey = (question.id + "Other") as keyof SurveyResponse;
  const answers = responses
    .filter((r) => r.role === question.role && r[otherKey])
    .map((r) => r[otherKey] as string);
  if (answers.length === 0) return null;
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-gray-500">기타 응답 ({answers.length}건)</p>
      <ul className="text-sm text-gray-700 space-y-1 list-disc list-inside">
        {answers.map((a, i) => (
          <li key={i}>{a}</li>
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

  const q6Answers = responses
    .filter((r) => r.q6Improvement)
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));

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
          <h2 className="font-bold">공통 개선의견 ({q6Answers.length}건)</h2>
          <div className="max-h-[32rem] overflow-y-auto border rounded">
            {q6Answers.length === 0 ? (
              <p className="text-sm text-gray-400 p-4">아직 의견이 없습니다.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-gray-50 sticky top-0">
                  <tr>
                    <th className="text-left px-3 py-2 w-24">소속</th>
                    <th className="text-left px-3 py-2">의견</th>
                  </tr>
                </thead>
                <tbody>
                  {q6Answers.map((r) => (
                    <tr key={r.id} className="border-t align-top">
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
                      <td className="px-3 py-2">{r.q6Improvement}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
