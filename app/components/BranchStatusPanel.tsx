"use client";

import { TACTILE_BUTTON } from "@/lib/tactileButton";

export type BranchForStatus = {
  id: string;
  name: string;
  branchType: string;
  submissionCompleted: boolean;
  actionCompleted: boolean;
};

// 지역본부용(/r)과 본사용(/hq/{regionId}) 화면이 공유하는 "지점/대리점 제작물
// 현황" 패널. 완료/미완료를 섞어서 지점 전체, 대리점 전체를 타원 배지로
// 보여준다 — 미완료는 주황색, 완료는 초록색, 누르면 그 거점만 필터링된다
// (2026-12-08 지역본부용에서 처음 도입, 2026-12-11 본사용에도 동일하게 추가).
export function BranchStatusPanel({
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
  branchesByType: BranchForStatus[];
  dealersByType: BranchForStatus[];
  // 거점별 제작물/조치결과 완료 건수(배지 괄호 표시용) — 상위 화면에서
  // items를 한 번 순회해 만든 Map을 그대로 전달받는다.
  branchCounts: Map<string, { itemCount: number; actionDoneCount: number }>;
  onSelect: (branchId: string) => void;
  // 전체 제작물 개수(아이템 단위, 거점수 아님) — 패널 제목에 쓰인다.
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
  branches: BranchForStatus[];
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
