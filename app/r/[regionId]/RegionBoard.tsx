"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { DERIVED_STATE_LABEL, DERIVED_STATE_BADGE_COLOR } from "@/lib/constants";
import { deriveItemState } from "@/lib/itemProgress";
import { TACTILE_BUTTON } from "@/lib/tactileButton";
import PhotoLightbox from "@/app/components/PhotoLightbox";
import ScreenBadge from "@/app/components/ScreenBadge";

export type RegionItem = {
  id: string;
  note: string | null;
  photoPath: string;
  actionPhotoPath: string | null;
  actionNote: string | null;
  branchId: string;
  branch: { name: string; branchType: string } | null;
  directiveCode: { label: string; description: string | null; requiresAction: boolean } | null;
  directiveComment: string | null;
};

export type RegionBranch = {
  id: string;
  name: string;
  branchType: string;
  submissionCompleted: boolean;
  actionCompleted: boolean;
};

export type RegionLock = {
  submissionRegionClosed: boolean;
  actionRegionClosed: boolean;
  submissionHqClosed: boolean;
  actionHqClosed: boolean;
  directivePublished: boolean;
};

export type RoundOption = {
  id: string;
  name: string;
  status: string;
};

type BranchTypeFilter = "ALL" | "지점" | "대리점";
const BRANCH_TYPE_ORDER: Record<string, number> = { 지점: 0, 대리점: 1 };

// 거점명 정렬: 영어로 시작하는 이름을 맨 앞에(그 안에서는 알파벳순), 그
// 뒤에 한글 이름을 가나다순으로 둔다. 상단 현황 패널과 하단 표가 서로 다른
// 기준으로 정렬돼 순서가 어긋나던 것을 통일하기 위한 공통 비교 함수
// (2026-12-10, 서부지역본부 "DMC수색" 사례로 발견).
function compareBranchDisplayName(a: string, b: string) {
  const aEnglish = /^[A-Za-z]/.test(a);
  const bEnglish = /^[A-Za-z]/.test(b);
  if (aEnglish !== bEnglish) return aEnglish ? -1 : 1;
  return aEnglish ? a.localeCompare(b) : a.localeCompare(b, "ko");
}

export default function RegionBoard({
  regionId,
  regionName,
  initialItems,
  branches: initialBranches,
  activeRoundName,
  initialLock,
  rounds,
  selectedRoundId,
  isPastRound,
}: {
  regionId: string;
  regionName: string;
  initialItems: RegionItem[];
  branches: RegionBranch[];
  activeRoundName: string | null;
  initialLock: RegionLock;
  rounds: RoundOption[];
  selectedRoundId: string | null;
  isPastRound: boolean;
}) {
  const router = useRouter();
  // 자동 새로고침은 없다 — Firestore 읽기 할당량을 아끼기 위해 "새로고침"
  // 버튼을 눌러야만 다시 불러온다(수백 개 지점이 동시에 화면을 켜두는
  // 실 운영 규모를 고려한 설계 결정).
  const [items, setItems] = useState(initialItems);
  const [branches, setBranches] = useState(initialBranches);
  const [lock, setLock] = useState(initialLock);
  const [submissionBusy, setSubmissionBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // 전체 지점/대리점 보기(기본) / 특정 한 곳만 보기. 목록은 가나다순(서버에서
  // 이미 name 기준으로 정렬되어 내려온다).
  const [selectedBranchId, setSelectedBranchId] = useState<string>("ALL");
  // 전체/지점/대리점 구분 필터. "전체"를 선택하면 지점 전체가 먼저, 대리점
  // 전체가 그다음 이어서 나온다.
  const [branchTypeFilter, setBranchTypeFilter] = useState<BranchTypeFilter>("ALL");

  const incompleteSubmission = branches.filter((b) => !b.submissionCompleted);
  const incompleteAction = branches.filter((b) => !b.actionCompleted);
  const allSubmissionComplete = incompleteSubmission.length === 0;
  const allActionComplete = incompleteAction.length === 0;
  // 완료/미완료를 섞지 않고 지점/대리점으로 나눠서, 각 거점을 완료여부에
  // 따라 색이 다른 타원 배지로 전부 보여준다(완료 포함 — 2026-12-08).
  const branchesByType = branches.filter((b) => b.branchType === "지점");
  const dealersByType = branches.filter((b) => b.branchType === "대리점");
  // 본사가 조치 지침을 배정하면(directiveCode가 보이면) 그때부터 조치결과
  // 입력 버튼/경고를 "추가로" 보여준다 — 전부 "유지"처럼 조치가 필요 없는
  // 지침이어도 소속 지점/대리점이 조치결과 입력을 마감할 수 있어야 하므로
  // 조치가 "필요한" 항목 존재 여부가 아니라 지침 배정 자체로 판단한다.
  // 제작물 전송 버튼은 조치 단계가 시작된 뒤에도 계속 보인다 — 조치결과
  // 단계에서도 새 제작물이 등록될 수 있기 때문(지점/대리점용과 같은
  // 원칙, 2026-10-27).
  const directiveStageStarted = items.some((i) => i.directiveCode !== null);

  // 거점 배지 괄호에 쓰는 건수: 제작물(items) 개수와 그중 조치결과가
  // 완료된(deriveItemState === "ACTION_DONE") 개수를 거점별로 집계한다.
  // RegionBoard가 이미 들고 있는 items state를 한 번만 순회해 Map으로
  // 만들 뿐, 추가 Firestore 쿼리는 전혀 없다(2026-12-10).
  const branchCounts = useMemo(() => {
    const m = new Map<string, { itemCount: number; actionDoneCount: number }>();
    for (const i of items) {
      const entry = m.get(i.branchId) ?? { itemCount: 0, actionDoneCount: 0 };
      entry.itemCount += 1;
      if (deriveItemState(i) === "ACTION_DONE") entry.actionDoneCount += 1;
      m.set(i.branchId, entry);
    }
    return m;
  }, [items]);

  // 패널 제목 괄호에 쓰는 지역본부 전체 합계(거점 단위가 아니라 제작물/
  // 조치결과 "개수" 단위) — branchCounts를 거점별로 또 더하지 않고 items를
  // 바로 써서 구한다(2026-12-10).
  const totalItemCount = items.length;
  const totalActionDoneCount = useMemo(
    () => items.filter((i) => deriveItemState(i) === "ACTION_DONE").length,
    [items]
  );

  const branchesForFilter =
    branchTypeFilter === "ALL" ? branches : branches.filter((b) => b.branchType === branchTypeFilter);

  const byBranchType =
    branchTypeFilter === "ALL" ? items : items.filter((i) => i.branch?.branchType === branchTypeFilter);
  const byBranch = selectedBranchId === "ALL"
    ? byBranchType
    : byBranchType.filter((i) => i.branchId === selectedBranchId);

  const visible = useMemo(() => {
    const branch = (branchId: string) => branches.find((b) => b.id === branchId);
    const branchName = (branchId: string) => branch(branchId)?.name ?? "";
    const branchTypeOrder = (branchId: string) =>
      BRANCH_TYPE_ORDER[branch(branchId)?.branchType ?? ""] ?? 2;
    return [...byBranch].sort((a, b) => {
      const ai = branchTypeOrder(a.branchId);
      const bi = branchTypeOrder(b.branchId);
      if (ai !== bi) return ai - bi;
      return compareBranchDisplayName(branchName(a.branchId), branchName(b.branchId));
    });
  }, [byBranch, branches]);

  // "새로고침": location.reload() 대신 데이터만 다시 받아온다 — 선택된
  // 지점(selectedBranchId)/유형 필터(branchTypeFilter)가 리셋되지 않도록.
  async function load() {
    setRefreshing(true);
    try {
      const params = new URLSearchParams();
      if (selectedRoundId) params.set("roundId", selectedRoundId);
      const res = await fetch(`/api/region/${regionId}${params.toString() ? `?${params.toString()}` : ""}`);
      if (!res.ok) {
        alert("새로고침에 실패했습니다. 다시 시도해주세요.");
        return;
      }
      const data = await res.json();
      setItems(data.items);
      setBranches(data.branches);
      setLock(data.lock);
    } finally {
      setRefreshing(false);
    }
  }

  async function patchItem(itemId: string, body: Record<string, unknown>) {
    const res = await fetch(`/api/region/${regionId}/items/${itemId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      alert("수정에 실패했습니다. 다시 시도해주세요.");
      return;
    }
    const { item } = await res.json();
    setItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, ...item } : i)));
  }

  async function deleteItem(itemId: string) {
    if (!confirm("이 제작물을 삭제할까요? 되돌릴 수 없습니다.")) return;
    const res = await fetch(`/api/region/${regionId}/items/${itemId}`, { method: "DELETE" });
    if (!res.ok) {
      alert("삭제에 실패했습니다. 다시 시도해주세요.");
      return;
    }
    setItems((prev) => prev.filter((i) => i.id !== itemId));
  }

  // 마감: 소속 활성 지점 전원이 해당 프로세스를 마감해야만 켤 수 있다(서버에서도
  // 검증). 끄는(마감 해제) 것은 전원완료 여부와 무관하게 항상 가능.
  async function toggleLock(process: "submission" | "action") {
    const setBusy = process === "submission" ? setSubmissionBusy : setActionBusy;
    setBusy(true);
    try {
      const res = await fetch(`/api/region/${regionId}/lock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ process }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data.error === "REGION_CLOSED") {
          alert("본사가 이미 마감한 프로세스입니다.");
        } else if (data.error === "BRANCHES_NOT_COMPLETE") {
          alert(`아직 마감하지 않은 지점/대리점이 ${data.incompleteCount}곳 있습니다 (전체 ${data.totalCount}곳 중).`);
        } else {
          alert("처리에 실패했습니다.");
        }
        return;
      }
      const { closed } = await res.json();
      setLock((prev) => ({
        ...prev,
        [process === "submission" ? "submissionRegionClosed" : "actionRegionClosed"]: closed,
      }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <ScreenBadge label="지역본부용" />
      <header className="bg-white border-b px-4 md:px-6 py-4 space-y-3">
        <div className="flex justify-between items-start gap-4">
          <div>
            <h1 className="text-2xl font-bold">{regionName} 현황</h1>
            <p className="text-base text-gray-500">
              {activeRoundName ? `${activeRoundName} · ` : ""}소속 지점의 전수조사 제출 현황
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={selectedRoundId ?? ""}
              onChange={(e) => {
                const params = new URLSearchParams();
                if (e.target.value) params.set("roundId", e.target.value);
                router.push(`/r/${regionId}${params.toString() ? `?${params.toString()}` : ""}`);
              }}
              className="text-sm border rounded px-2 py-1.5"
            >
              {rounds.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} {r.status !== "진행중" ? "(마감)" : ""}
                </option>
              ))}
            </select>
            <button
              onClick={load}
              disabled={refreshing}
              className={`${TACTILE_BUTTON} text-sm bg-blue-600 text-white px-3 py-1.5 whitespace-nowrap disabled:opacity-60`}
            >
              {refreshing ? "새로고침 중..." : "새로고침"}
            </button>
          </div>
        </div>

        {isPastRound && (
          <p className="text-sm font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            과거 라운드(읽기전용) — {activeRoundName}. 조회만 가능하며 수정/마감 버튼은 비활성화됩니다.
          </p>
        )}

        {/* 제작물 전송 버튼은 항상 보인다 — 조치 단계가 시작된 뒤에도 새
            제작물이 추가로 등록될 수 있어서 누적으로 남겨둔다. 조치결과
            버튼은 조치가 필요한 지침이 배포된 시점부터 추가로 나타난다. */}
        {activeRoundName && !isPastRound && (
          <div className="flex flex-wrap gap-2">
            {lock.submissionHqClosed ? (
              <span className="inline-block text-sm px-4 py-2 rounded bg-gray-200 text-gray-500">
                본사 제작물 전송 마감됨
              </span>
            ) : (
              <button
                onClick={() => toggleLock("submission")}
                disabled={submissionBusy || (!lock.submissionRegionClosed && !allSubmissionComplete)}
                className={`${TACTILE_BUTTON} px-4 py-2.5 text-sm whitespace-nowrap ${
                  lock.submissionRegionClosed
                    ? "bg-white border text-gray-700"
                    : allSubmissionComplete
                      ? "bg-blue-600 text-white"
                      : "bg-gray-200 text-gray-400"
                }`}
              >
                {lock.submissionRegionClosed
                  ? "제작물 전송 지역본부 마감 해제"
                  : `제작물 전송 지역본부 마감 (${branches.length - incompleteSubmission.length}/${branches.length})`}
              </button>
            )}
          </div>
        )}
        {activeRoundName && !isPastRound && directiveStageStarted && (
          <div className="flex flex-wrap gap-2">
            {lock.actionHqClosed ? (
              <span className="inline-block text-sm px-4 py-2 rounded bg-gray-200 text-gray-500">
                본사 조치결과 마감됨
              </span>
            ) : (
              <button
                onClick={() => toggleLock("action")}
                disabled={actionBusy || (!lock.actionRegionClosed && !allActionComplete)}
                className={`${TACTILE_BUTTON} px-4 py-2.5 text-sm whitespace-nowrap ${
                  lock.actionRegionClosed
                    ? "bg-white border text-gray-700"
                    : allActionComplete
                      ? "bg-blue-600 text-white"
                      : "bg-gray-200 text-gray-400"
                }`}
              >
                {lock.actionRegionClosed
                  ? "조치결과 입력 지역본부 마감 해제"
                  : `조치결과 입력 지역본부 마감 (${branches.length - incompleteAction.length}/${branches.length})`}
              </button>
            )}
          </div>
        )}

        {!isPastRound && !lock.submissionHqClosed && (
          <BranchStatusPanel
            title="제작물 현황"
            completedKey="submissionCompleted"
            branchesByType={branchesByType}
            dealersByType={dealersByType}
            branchCounts={branchCounts}
            totalItemCount={totalItemCount}
            onSelect={(id) => {
              setSelectedBranchId(id);
              const b = branches.find((x) => x.id === id);
              if (b) setBranchTypeFilter(b.branchType === "대리점" ? "대리점" : "지점");
            }}
          />
        )}

        {!isPastRound && directiveStageStarted && !lock.actionHqClosed && (
          <BranchStatusPanel
            title="조치결과 현황"
            completedKey="actionCompleted"
            branchesByType={branchesByType}
            dealersByType={dealersByType}
            branchCounts={branchCounts}
            totalItemCount={totalItemCount}
            totalActionDoneCount={totalActionDoneCount}
            showActionCount
            onSelect={(id) => {
              setSelectedBranchId(id);
              const b = branches.find((x) => x.id === id);
              if (b) setBranchTypeFilter(b.branchType === "대리점" ? "대리점" : "지점");
            }}
          />
        )}

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border overflow-hidden text-sm font-medium">
            {(["ALL", "지점", "대리점"] as BranchTypeFilter[]).map((f) => (
              <button
                key={f}
                onClick={() => {
                  setBranchTypeFilter(f);
                  setSelectedBranchId("ALL");
                }}
                className={`px-3 py-1.5 ${branchTypeFilter === f ? "bg-gray-900 text-white" : "bg-white text-gray-600"}`}
              >
                {f === "ALL" ? "전체" : f}
              </button>
            ))}
          </div>
          <select
            value={selectedBranchId}
            onChange={(e) => setSelectedBranchId(e.target.value)}
            className="text-sm border rounded px-2 py-1.5"
          >
            <option value="ALL">
              {branchTypeFilter === "ALL" ? "전체 지점/대리점" : `전체 ${branchTypeFilter}`}
            </option>
            {branchesForFilter.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.branchType})
              </option>
            ))}
          </select>
        </div>
      </header>

      {/*
        지점 화면과 동일한 하나의 표 양식. 비고는 본사가 이 지역본부의
        제작물 전송을 마감하기 전까지 지역본부가 바로 고칠 수 있다(지점의
        마감 여부와 무관).
      */}
      <main className="px-4 md:px-6 py-4 pb-10">
        <div className="bg-white border rounded-lg overflow-x-auto">
          <table className="w-full text-base border-collapse">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="text-left px-4 py-3 font-semibold whitespace-nowrap border-r">지역본부</th>
                <th className="text-left px-4 py-3 font-semibold whitespace-nowrap border-r">거점명</th>
                <th className="text-left px-4 py-3 font-semibold border-r">제작물 사진</th>
                <th className="text-left px-4 py-3 font-semibold border-r">비고</th>
                <th className="text-left px-4 py-3 font-semibold whitespace-nowrap border-r">조치 지침</th>
                <th className="text-left px-4 py-3 font-semibold border-r">조치 결과</th>
                <th className="text-left px-4 py-3 font-semibold whitespace-nowrap border-r">상태</th>
                <th className="text-left px-4 py-3 font-semibold whitespace-nowrap"></th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-center text-gray-400 py-10">
                    표시할 항목이 없습니다.
                  </td>
                </tr>
              )}
              {visible.map((item, idx) => {
                const branchType = (id: string) => branches.find((b) => b.id === id)?.branchType ?? "";
                const showGroupHeader =
                  branchTypeFilter === "ALL" &&
                  (idx === 0 || branchType(visible[idx - 1].branchId) !== branchType(item.branchId));
                const branchInfo = branches.find((b) => b.id === item.branchId);
                return (
                  <ItemRow
                    key={item.id}
                    item={item}
                    regionName={regionName}
                    groupHeader={showGroupHeader ? branchType(item.branchId) : null}
                    onPatch={(body) => patchItem(item.id, body)}
                    onDelete={() => deleteItem(item.id)}
                    disabled={isPastRound || lock.submissionHqClosed}
                    submissionCompleted={branchInfo?.submissionCompleted ?? false}
                    actionCompleted={branchInfo?.actionCompleted ?? false}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}

// 완료/미완료를 섞어서 지점 전체, 대리점 전체를 타원 배지로 보여준다.
// 미완료는 주황색, 완료는 초록색 — 배지를 누르면 아래 표가 그 거점만
// 보이도록 필터링된다(2026-12-08, 사용자 요청: 미완료만 보이던 것을
// 완료 포함 전체로, 텍스트 목록을 버튼형 배지로 변경).
function BranchStatusPanel({
  title,
  completedKey,
  branchesByType,
  dealersByType,
  branchCounts,
  onSelect,
  totalItemCount,
  totalActionDoneCount,
  showActionCount,
}: {
  title: string;
  completedKey: "submissionCompleted" | "actionCompleted";
  branchesByType: RegionBranch[];
  dealersByType: RegionBranch[];
  // 거점별 제작물/조치결과 완료 건수(배지 괄호 표시용) — RegionBoard에서
  // items를 한 번 순회해 만든 Map을 그대로 전달받는다.
  branchCounts: Map<string, { itemCount: number; actionDoneCount: number }>;
  onSelect: (branchId: string) => void;
  // 지역본부 전체 제작물 개수(아이템 단위, 거점수 아님) — 두 패널 제목에
  // 모두 쓰인다.
  totalItemCount: number;
  // 조치결과 현황 패널에서만 넘어온다 — 조치결과 완료된 아이템 총 개수.
  totalActionDoneCount?: number;
  // true면 조치결과 현황 패널(제목에 "/조치결과 개수 M" 추가, 거점 배지에
  // 두 번째 숫자 표시) — completedKey==="actionCompleted"와 사실상 같은
  // 의미지만, 호출부 의도를 명시적으로 드러내기 위해 별도 플래그로 받는다.
  showActionCount?: boolean;
}) {
  return (
    <div className="border rounded-lg p-3 space-y-2 bg-white">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-base font-medium text-gray-800">
          {title}{" "}
          <span className="text-gray-400 font-normal">
            {showActionCount
              ? `(제작물 개수 ${totalItemCount} / 조치결과 개수 ${totalActionDoneCount ?? 0})`
              : `(제작물 개수 ${totalItemCount})`}
          </span>
        </p>
        <div className="flex items-center gap-3 text-sm text-gray-500">
          <span className="inline-flex items-center gap-1">
            <span className="inline-block w-3 h-3 rounded-full bg-green-100 border border-green-300" />
            완료
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block w-3 h-3 rounded-full bg-amber-100 border border-amber-300" />
            미완료
          </span>
        </div>
      </div>
      {branchesByType.length > 0 && (
        <BranchBadgeGroup
          label="지점"
          branches={branchesByType}
          completedKey={completedKey}
          branchCounts={branchCounts}
          onSelect={onSelect}
          showActionCount={showActionCount}
        />
      )}
      {dealersByType.length > 0 && (
        <BranchBadgeGroup
          label="대리점"
          branches={dealersByType}
          completedKey={completedKey}
          branchCounts={branchCounts}
          onSelect={onSelect}
          showActionCount={showActionCount}
        />
      )}
    </div>
  );
}

function BranchBadgeGroup({
  label,
  branches,
  completedKey,
  branchCounts,
  onSelect,
  showActionCount,
}: {
  label: string;
  branches: RegionBranch[];
  completedKey: "submissionCompleted" | "actionCompleted";
  branchCounts: Map<string, { itemCount: number; actionDoneCount: number }>;
  onSelect: (branchId: string) => void;
  // true(조치결과 현황 패널)면 "(제작물개수/조치결과완료개수)" 두 숫자,
  // false/undefined(제작물 현황 패널)면 "(제작물개수)" 숫자 하나만 표시.
  showActionCount?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-start gap-1.5">
      <span className="text-sm font-medium text-gray-500 whitespace-nowrap pt-1">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {branches.map((b) => {
          const done = b[completedKey];
          // 괄호 안 숫자: 제작물이 아직 하나도 없는 거점은 Map에 키가
          // 없으므로 "(0)"/"(0/0)"으로 자연스럽게 처리된다(에러/undefined
          // 노출 없음).
          const counts = branchCounts.get(b.id) ?? { itemCount: 0, actionDoneCount: 0 };
          return (
            <button
              key={b.id}
              onClick={() => onSelect(b.id)}
              className={`${TACTILE_BUTTON} text-sm px-3 py-1 rounded-full font-medium whitespace-nowrap ${
                done ? "bg-green-100 text-green-800 border border-green-300" : "bg-amber-100 text-amber-800 border border-amber-300"
              }`}
              title={done ? "완료" : "미완료"}
            >
              {b.name} ({showActionCount ? `${counts.itemCount}/${counts.actionDoneCount}` : counts.itemCount})
            </button>
          );
        })}
      </div>
    </div>
  );
}

function NoteInput({
  value,
  onPatch,
  disabled,
}: {
  value: string | null;
  onPatch: (body: Record<string, unknown>) => Promise<void>;
  disabled: boolean;
}) {
  const [text, setText] = useState(value ?? "");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 서버에서 새로 불러온 값으로 입력칸을 동기화해야 함
    setText(value ?? "");
  }, [value]);

  return (
    <input
      value={text}
      disabled={disabled}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        if (text !== (value ?? "")) onPatch({ note: text });
      }}
      placeholder="추가 설명이 필요할 경우 남겨주세요"
      className="border rounded px-2 py-1 text-base w-full min-w-[10rem] disabled:bg-gray-50 disabled:text-gray-400"
    />
  );
}

function ItemRow({
  item,
  regionName,
  groupHeader,
  onPatch,
  onDelete,
  disabled,
  submissionCompleted,
  actionCompleted,
}: {
  item: RegionItem;
  regionName: string;
  groupHeader: string | null;
  onPatch: (body: Record<string, unknown>) => Promise<void>;
  onDelete: () => void;
  disabled: boolean;
  submissionCompleted: boolean;
  actionCompleted: boolean;
}) {
  const state = deriveItemState(item);
  return (
    <>
      {groupHeader && (
        <tr className="bg-gray-100">
          <td colSpan={8} className="px-4 py-1.5 text-sm font-bold text-gray-500">
            {groupHeader}
          </td>
        </tr>
      )}
      <tr className="border-b align-top">
        <td className="px-4 py-4 whitespace-nowrap border-r">{regionName}</td>
        <td className="px-4 py-4 whitespace-nowrap border-r">
          {item.branch?.name ?? "-"}
          <span className="text-gray-400"> ({item.branch?.branchType})</span>
        </td>
        <td className="px-4 py-4 border-r">
          <PhotoLightbox path={item.photoPath} />
        </td>
        <td className="px-4 py-4 border-r">
          <NoteInput value={item.note} onPatch={onPatch} disabled={disabled} />
        </td>
        <td className="px-4 py-4 border-r">
          {item.directiveCode ? (
            <div>
              <span
                className={`font-semibold ${item.directiveCode.requiresAction ? "text-red-700" : "text-green-700"}`}
              >
                {item.directiveCode.label}
              </span>
              {item.directiveCode.description && (
                <p className="text-sm text-gray-700 mt-0.5">{item.directiveCode.description}</p>
              )}
              {item.directiveComment && (
                <p className="text-sm font-bold text-red-600 mt-1">{item.directiveComment}</p>
              )}
            </div>
          ) : (
            <span className="text-gray-300">-</span>
          )}
        </td>
        <td className="px-4 py-4 border-r">
          {item.actionPhotoPath ? (
            <>
              <PhotoLightbox path={item.actionPhotoPath} />
              {item.actionNote && <p className="text-sm text-gray-600 mt-1">{item.actionNote}</p>}
            </>
          ) : (
            <span className="text-gray-300">-</span>
          )}
        </td>
        <td className="px-4 py-4 whitespace-nowrap space-y-1 border-r">
          {state && (
            <span className={`block w-fit text-sm font-medium px-3 py-1.5 rounded ${DERIVED_STATE_BADGE_COLOR[state]}`}>
              {DERIVED_STATE_LABEL[state]}
            </span>
          )}
          {submissionCompleted && (
            <span className="block w-fit text-xs font-medium px-2 py-1 rounded bg-gray-700 text-white">
              {item.branch?.branchType ?? "지점"} 제작물 전송 마감
            </span>
          )}
          {actionCompleted && (
            <span className="block w-fit text-xs font-medium px-2 py-1 rounded bg-gray-500 text-white">
              {item.branch?.branchType ?? "지점"} 조치결과 입력 마감
            </span>
          )}
        </td>
        <td className="px-4 py-4 whitespace-nowrap">
          {!disabled && (
            <button onClick={onDelete} className="text-sm text-red-600">
              삭제
            </button>
          )}
        </td>
      </tr>
    </>
  );
}
