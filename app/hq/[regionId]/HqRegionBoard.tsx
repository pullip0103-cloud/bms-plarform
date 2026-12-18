"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DERIVED_STATE_LABEL, DERIVED_STATE_BADGE_COLOR } from "@/lib/constants";
import { deriveItemState } from "@/lib/itemProgress";
import { TACTILE_BUTTON } from "@/lib/tactileButton";
import PhotoLightbox from "@/app/components/PhotoLightbox";
import ScreenBadge from "@/app/components/ScreenBadge";
import { BranchStatusPanel } from "@/app/components/BranchStatusPanel";

export type HqItem = {
  id: string;
  note: string | null;
  photoPath: string;
  actionPhotoPath: string | null;
  actionNote: string | null;
  branchId: string;
  branch: { name: string; branchType: string } | null;
  directiveCode: { id: string; label: string; description: string | null; requiresAction: boolean } | null;
  directiveComment: string | null;
};

export type DirectiveCodeOption = {
  id: string;
  label: string;
  description: string | null;
  requiresAction: boolean;
};

export type HqBranch = {
  id: string;
  name: string;
  branchType: string;
  submissionCompleted: boolean;
  actionCompleted: boolean;
};

export type HqLock = {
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

// 처리 지침 7개 중 1~3번(유지류, requiresAction=false)과 4~7번(철거/이동비치/
// 판단불가/교체, requiresAction=true) 두 분류로 나눠 보는 필터 — 지역본부용
// (/r)과 동일한 패턴(2026-12-15).
type DirectiveCategoryFilter = "ALL" | "KEEP" | "ACTION";

// 표 정렬 — 지점 전체를 먼저, 대리점 전체를 그다음에 두고, 각 구간 안에서는
// 거점명 가나다순(영어 이름은 맨 앞)으로 — 지역본부용(/r)과 동일한 기준으로
// 맞춘다(2026-12-15, 본사용만 거점명 알파벳순으로 지점/대리점이 섞여 보이던
// 것을 수정).
const BRANCH_TYPE_ORDER: Record<string, number> = { 지점: 0, 대리점: 1 };

function compareBranchDisplayName(a: string, b: string) {
  const aEnglish = /^[A-Za-z]/.test(a);
  const bEnglish = /^[A-Za-z]/.test(b);
  if (aEnglish !== bEnglish) return aEnglish ? -1 : 1;
  return aEnglish ? a.localeCompare(b) : a.localeCompare(b, "ko");
}

export default function HqRegionBoard({
  regionId,
  regionName,
  initialItems,
  branches: initialBranches,
  directiveCodes,
  initialLock,
  rounds,
  selectedRoundId,
  isPastRound,
}: {
  regionId: string;
  regionName: string;
  initialItems: HqItem[];
  branches: HqBranch[];
  directiveCodes: DirectiveCodeOption[];
  initialLock: HqLock;
  rounds: RoundOption[];
  selectedRoundId: string | null;
  isPastRound: boolean;
}) {
  const router = useRouter();
  // 자동 새로고침은 없다 — Firestore 읽기 할당량을 아끼기 위해 "새로고침"
  // 버튼을 눌러야만 다시 불러온다.
  const [items, setItems] = useState(initialItems);
  const [branches, setBranches] = useState(initialBranches);
  const [lock, setLock] = useState(initialLock);
  const [busyProcess, setBusyProcess] = useState<"submission" | "action" | "directive" | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // 지점/대리점 구분 필터. "전체"가 기본값.
  const [branchTypeFilter, setBranchTypeFilter] = useState<BranchTypeFilter>("ALL");
  // 전체 지점/대리점 보기(기본) / 특정 한 곳만 보기 — 지역본부용과 동일한 패턴.
  const [selectedBranchId, setSelectedBranchId] = useState<string>("ALL");
  // 처리 지침 분류 필터(유지 1~3 / 철거·판단불가·교체 4~7).
  const [directiveCategoryFilter, setDirectiveCategoryFilter] = useState<DirectiveCategoryFilter>("ALL");

  // 본사가 조치 지침을 "배포"하면 그때부터 조치결과 현황 패널을 추가로
  // 보여준다 — 지역본부용(/r)과 동일한 기준(directivePublished, 2026-12-11).
  const directiveStageStarted = lock.directivePublished;

  // 지역본부용(/r)과 동일한 패널을 본사용에도 똑같이 보여주기 위한 집계 —
  // 거점별 제작물/조치결과완료 건수(배지 괄호 표시용)와 지역본부 전체 합계.
  // 이미 들고 있는 items state를 한 번만 순회할 뿐, 추가 Firestore 쿼리는
  // 없다(2026-12-11).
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
  const totalItemCount = items.length;
  const totalActionDoneCount = useMemo(
    () => items.filter((i) => deriveItemState(i) === "ACTION_DONE").length,
    [items]
  );
  const branchesByType = branches.filter((b) => b.branchType === "지점");
  const dealersByType = branches.filter((b) => b.branchType === "대리점");

  const branchesForFilter =
    branchTypeFilter === "ALL" ? branches : branches.filter((b) => b.branchType === branchTypeFilter);

  const visible = (
    branchTypeFilter === "ALL" ? items : items.filter((i) => i.branch?.branchType === branchTypeFilter)
  )
    .filter((i) => selectedBranchId === "ALL" || i.branchId === selectedBranchId)
    .filter((i) =>
      directiveCategoryFilter === "ALL"
        ? true
        : directiveCategoryFilter === "ACTION"
          ? i.directiveCode?.requiresAction === true
          : i.directiveCode?.requiresAction === false
    )
    .slice()
    .sort((a, b) => {
      const ai = BRANCH_TYPE_ORDER[a.branch?.branchType ?? ""] ?? 2;
      const bi = BRANCH_TYPE_ORDER[b.branch?.branchType ?? ""] ?? 2;
      if (ai !== bi) return ai - bi;
      return compareBranchDisplayName(a.branch?.name ?? "", b.branch?.name ?? "");
    });

  // "새로고침": location.reload() 대신 데이터만 다시 받아온다 — 선택된
  // 지점(selectedBranchId)/유형 필터(branchTypeFilter)가 리셋되지 않도록.
  async function load() {
    setRefreshing(true);
    try {
      const params = new URLSearchParams();
      if (selectedRoundId) params.set("roundId", selectedRoundId);
      const res = await fetch(`/api/hq/${regionId}${params.toString() ? `?${params.toString()}` : ""}`);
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

  // 이미 선택된 코드를 다시 누르면 지침을 해제한다(directiveCodeId: null).
  async function assignDirective(itemId: string, directiveCodeId: string) {
    const current = items.find((i) => i.id === itemId);
    const nextCodeId = current?.directiveCode?.id === directiveCodeId ? null : directiveCodeId;
    const res = await fetch(`/api/hq/items/${itemId}/directive`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ directiveCodeId: nextCodeId }),
    });
    if (!res.ok) {
      alert("지침 처리에 실패했습니다.");
      return;
    }
    const code = nextCodeId ? directiveCodes.find((c) => c.id === nextCodeId) : null;
    setItems((prev) =>
      prev.map((i) =>
        i.id === itemId
          ? {
              ...i,
              directiveCode: code
                ? { id: code.id, label: code.label, description: code.description, requiresAction: code.requiresAction }
                : null,
            }
          : i
      )
    );
  }

  // 조치 지침 코멘트(현장 전달용 자유 텍스트) — 지침 코드와 독립적으로
  // 저장/수정된다. 코드를 안 바꿔도 코멘트만 고칠 수 있어야 해서 별도 함수.
  async function saveDirectiveComment(itemId: string, directiveComment: string) {
    const res = await fetch(`/api/hq/items/${itemId}/directive`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ directiveComment }),
    });
    if (!res.ok) {
      alert("코멘트 저장에 실패했습니다.");
      return;
    }
    setItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, directiveComment: directiveComment.trim() || null } : i)));
  }

  async function deleteItem(itemId: string) {
    if (!confirm("이 제작물을 삭제할까요? 되돌릴 수 없습니다.")) return;
    const res = await fetch(`/api/hq/items/${itemId}`, { method: "DELETE" });
    if (!res.ok) {
      alert("삭제에 실패했습니다. 다시 시도해주세요.");
      return;
    }
    setItems((prev) => prev.filter((i) => i.id !== itemId));
  }

  async function toggleLock(process: "submission" | "action" | "directive") {
    setBusyProcess(process);
    try {
      const res = await fetch(`/api/hq/regions/${regionId}/lock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ process }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data.error === "SUBMISSION_NOT_CLOSED") {
          alert("제작물 전송을 먼저 마감해야 조치 지침을 배포할 수 있습니다.");
        } else {
          alert("처리에 실패했습니다.");
        }
        return;
      }
      const { value } = await res.json();
      setLock((prev) => ({
        ...prev,
        [process === "submission" ? "submissionHqClosed" : process === "action" ? "actionHqClosed" : "directivePublished"]: value,
      }));
    } finally {
      setBusyProcess(null);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <ScreenBadge label="본사용" />
      <header className="bg-white border-b px-6 py-4 space-y-3">
        <div className="flex justify-between items-start gap-4">
          <div>
            <Link href="/hq/admin" className="text-sm text-blue-600 font-medium">
              ← 관리 설정으로
            </Link>
            <div className="flex items-center gap-2 mt-1">
              <h1 className="text-2xl font-bold">{regionName} 전체 현황</h1>
              {isPastRound && (
                <span className="text-xs font-medium px-2 py-1 rounded bg-gray-200 text-gray-600">읽기전용</span>
              )}
              {lock.submissionRegionClosed && !lock.submissionHqClosed && (
                <span className="text-xs font-medium px-2 py-1 rounded bg-blue-100 text-blue-800">
                  지역본부 제작물 전송 마감
                </span>
              )}
              {lock.actionRegionClosed && !lock.actionHqClosed && (
                <span className="text-xs font-medium px-2 py-1 rounded bg-blue-100 text-blue-800">
                  지역본부 조치결과 입력 마감
                </span>
              )}
            </div>
          </div>
          <button
            onClick={load}
            disabled={refreshing}
            className={`${TACTILE_BUTTON} text-sm bg-blue-600 text-white px-3 py-1.5 whitespace-nowrap disabled:opacity-60`}
          >
            {refreshing ? "새로고침 중..." : "새로고침"}
          </button>
        </div>

        {/* 라운드 탭 — 과거 라운드를 선택해도 드롭다운 대신 탭으로 전환되고,
            선택된 라운드는 진행중 라운드와 동일한 화면 구성(현황 패널·표)으로
            보인다. 다만 마감/지침 배포 버튼은 과거 라운드에서는 계속
            비활성화된다(이미 끝난 라운드라 되돌릴 수 없음). */}
        <div className="flex flex-wrap gap-1.5 border-b pb-px">
          {rounds.map((r) => {
            const active = r.id === selectedRoundId;
            return (
              <button
                key={r.id}
                onClick={() => {
                  const params = new URLSearchParams();
                  params.set("roundId", r.id);
                  router.push(`/hq/${regionId}?${params.toString()}`);
                }}
                className={`text-sm font-medium px-3 py-1.5 rounded-t-lg border border-b-0 whitespace-nowrap ${
                  active
                    ? "bg-white text-gray-900 border-gray-300 -mb-px"
                    : "bg-gray-100 text-gray-500 border-transparent hover:bg-gray-200"
                }`}
              >
                {r.name} {r.status !== "진행중" && <span className="text-gray-400">(마감)</span>}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => toggleLock("submission")}
            disabled={busyProcess === "submission" || isPastRound}
            className={`${TACTILE_BUTTON} px-4 py-2.5 text-sm whitespace-nowrap ${
              lock.submissionHqClosed ? "bg-gray-700 text-white" : "bg-red-50 text-red-700 border border-red-200"
            }`}
          >
            {lock.submissionHqClosed ? "제작물 전송 마감 해제" : "제작물 전송 마감"}
          </button>
          <button
            onClick={() => toggleLock("directive")}
            disabled={busyProcess === "directive" || !lock.submissionHqClosed || isPastRound}
            title={!lock.submissionHqClosed ? "제작물 전송을 먼저 마감해야 배포할 수 있습니다" : undefined}
            className={`${TACTILE_BUTTON} px-4 py-2.5 text-sm whitespace-nowrap ${
              !lock.submissionHqClosed
                ? "bg-gray-100 text-gray-400"
                : lock.directivePublished
                  ? "bg-gray-700 text-white"
                  : "bg-blue-600 text-white"
            }`}
          >
            {lock.directivePublished ? "조치 지침 배포 취소" : "조치 지침 배포"}
          </button>
          <button
            onClick={() => toggleLock("action")}
            disabled={busyProcess === "action" || isPastRound}
            className={`${TACTILE_BUTTON} px-4 py-2.5 text-sm whitespace-nowrap ${
              lock.actionHqClosed ? "bg-gray-700 text-white" : "bg-red-50 text-red-700 border border-red-200"
            }`}
          >
            {lock.actionHqClosed ? "조치결과 마감 해제" : "조치결과 마감"}
          </button>
        </div>

        {!lock.directivePublished && (
          <p className="text-sm text-gray-400">
            조치 지침은 아직 배포되지 않았습니다 — 지역본부/지점 화면에는 보이지 않고, 여기서 입력한 내용은 초안으로만 저장됩니다.
          </p>
        )}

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

        {directiveStageStarted && (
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
          {directiveStageStarted && (
            <div className="flex rounded-lg border overflow-hidden text-sm font-medium">
              {([
                { key: "ALL", label: "전체" },
                { key: "KEEP", label: "유지(①~③)" },
                { key: "ACTION", label: "철거·판단불가·교체(④~⑦)" },
              ] as { key: DirectiveCategoryFilter; label: string }[]).map((f) => (
                <button
                  key={f.key}
                  onClick={() => setDirectiveCategoryFilter(f.key)}
                  className={`px-3 py-1.5 whitespace-nowrap ${
                    directiveCategoryFilter === f.key ? "bg-gray-900 text-white" : "bg-white text-gray-600"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      <main className="px-6 py-4 pb-10">
        <div className="bg-white border rounded-lg overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="text-left px-3 py-2 font-medium whitespace-nowrap">거점명</th>
                <th className="text-left px-3 py-2 font-medium">제작물 사진</th>
                <th className="text-left px-3 py-2 font-medium">비고</th>
                <th className="text-left px-3 py-2 font-medium whitespace-nowrap">조치 지침</th>
                <th className="text-left px-3 py-2 font-medium">조치 결과</th>
                <th className="text-left px-3 py-2 font-medium whitespace-nowrap">상태</th>
                <th className="text-left px-3 py-2 font-medium whitespace-nowrap"></th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-center text-gray-400 py-10">
                    표시할 항목이 없습니다.
                  </td>
                </tr>
              )}
              {visible.map((item) => (
                <ItemTableRow
                  key={item.id}
                  item={item}
                  directiveCodes={directiveCodes}
                  directivePublished={lock.directivePublished}
                  assignDirective={assignDirective}
                  onSaveComment={(comment) => saveDirectiveComment(item.id, comment)}
                  onDelete={() => deleteItem(item.id)}
                  disabled={isPastRound}
                />
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}

function ItemTableRow({
  item,
  directiveCodes,
  directivePublished,
  assignDirective,
  onSaveComment,
  onDelete,
  disabled,
}: {
  item: HqItem;
  directiveCodes: DirectiveCodeOption[];
  directivePublished: boolean;
  assignDirective: (itemId: string, directiveCodeId: string) => void;
  onSaveComment: (comment: string) => Promise<void>;
  onDelete: () => void;
  disabled: boolean;
}) {
  const state = deriveItemState(item);
  return (
    <tr className="border-b align-top">
      <td className="px-3 py-3 whitespace-nowrap">
        {item.branch?.name ?? "-"}
        <span className="text-gray-400"> ({item.branch?.branchType})</span>
      </td>
      <td className="px-3 py-3">
        <PhotoLightbox path={item.photoPath} size="sm" />
      </td>
      <td className="px-3 py-3 text-gray-600">{item.note ?? "-"}</td>
      <td className="px-3 py-3">
        {/*
          본사는 건의 조치결과 진행 여부나 마감 상태와 무관하게 조치지침을
          언제든 입력/변경할 수 있다 — 입력 여부 자체가 본사의 선택이라
          프로세스로 막을 이유가 없다. 버튼은 라벨만 한 줄로 나열하고
          (스크롤 없이 한눈에), 설명은 공간을 쓰지 않도록 title 속성으로
          올려 커서를 올렸을 때만 보이게 한다. 미배포 상태면 "초안" 표시.
        */}
        {item.directiveCode && (
          <p className={`font-semibold mb-1.5 ${item.directiveCode.requiresAction ? "text-red-700" : "text-green-700"}`}>
            현재: {item.directiveCode.label}
            {!directivePublished && <span className="text-gray-400 font-normal"> (초안)</span>}
          </p>
        )}
        <div className="flex flex-wrap gap-1">
          {directiveCodes.map((c) => {
            const selected = item.directiveCode?.id === c.id;
            return (
              <button
                key={c.id}
                onClick={() => assignDirective(item.id, c.id)}
                disabled={disabled}
                title={c.description ?? undefined}
                className={`text-xs font-semibold rounded px-2 py-1 border whitespace-nowrap disabled:opacity-50 ${
                  selected ? "ring-2 ring-offset-1" : ""
                } ${
                  c.requiresAction
                    ? `border-red-200 bg-red-50 hover:bg-red-100 text-red-700 ${selected ? "ring-red-400" : ""}`
                    : `border-green-200 bg-green-50 hover:bg-green-100 text-green-700 ${selected ? "ring-green-400" : ""}`
                }`}
              >
                {c.label}
              </button>
            );
          })}
        </div>
        <DirectiveCommentInput value={item.directiveComment} onSave={onSaveComment} disabled={disabled} />
      </td>
      <td className="px-3 py-3">
        {item.actionPhotoPath ? (
          <>
            <PhotoLightbox path={item.actionPhotoPath} size="sm" />
            {item.actionNote && <p className="text-sm text-gray-600 mt-1">{item.actionNote}</p>}
          </>
        ) : (
          <span className="text-gray-300">-</span>
        )}
      </td>
      <td className="px-3 py-3 whitespace-nowrap">
        {state ? (
          <span className={`text-xs px-2 py-1 rounded ${DERIVED_STATE_BADGE_COLOR[state]}`}>
            {DERIVED_STATE_LABEL[state]}
          </span>
        ) : (
          <span className="text-gray-300">-</span>
        )}
      </td>
      <td className="px-3 py-3 whitespace-nowrap">
        {!disabled && (
          <button onClick={onDelete} className="text-xs text-red-600">
            삭제
          </button>
        )}
      </td>
    </tr>
  );
}

// 조치 지침 코멘트 입력칸 — 현장(지역본부/지점)에 특별히 전달할 말이 있을
// 때만 채운다(선택 사항). onBlur에만 저장해 타이핑마다 요청을 보내지
// 않는다. 지침 코드 변경과 별개로 언제든 고칠 수 있다.
function DirectiveCommentInput({
  value,
  onSave,
  disabled,
}: {
  value: string | null;
  onSave: (comment: string) => Promise<void>;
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
        if (text !== (value ?? "")) onSave(text);
      }}
      placeholder="현장에 전달할 코멘트 (선택)"
      className="mt-2 w-full border rounded px-2 py-1 text-xs disabled:bg-gray-50 disabled:text-gray-400"
    />
  );
}
