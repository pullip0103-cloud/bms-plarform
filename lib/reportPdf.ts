// 라운드 결과 PDF 리포트(지역본부용 13개 + 본사용 종합 1개)를 만드는 데
// 필요한 공통 로직 — HTML 문자열 생성과 PDF 북마크(Outline) 주입. fs로
// 파일을 직접 쓰거나 특정 브라우저(Edge/Chromium)를 실행하는 부분은 여기에
// 두지 않는다 — 그래야 로컬 CLI(scripts/buildRoundPdf.mjs, msedge 헤드리스)와
// 서버 API 라우트(app/api/hq/reports/route.ts, puppeteer-core+Chromium)가
// 완전히 같은 생성 코드를 공유하면서도 각자의 렌더링 방식만 다르게 쓸 수
// 있다(2026-12-16).
import fs from "fs";
import path from "path";
import { PDFDocument, PDFName, PDFHexString, PDFNumber, type PDFRef } from "pdf-lib";
import { adminDb } from "./firebase/admin.ts";

const KIA_ORANGE = "#C8102E";
const DARK = "#1A1A1A";
const GRAY = "#666666";

export type ReportDirectiveCode = {
  label: string;
  description: string | null;
  requiresAction: boolean;
};

export type ReportItem = {
  id: string;
  branchId: string;
  branchName: string;
  branchType: string;
  regionId: string | null;
  regionName: string;
  note: string | null;
  photoPath: string;
  actionPhotoPath: string | null;
  actionNote: string | null;
  directiveCode: ReportDirectiveCode | null;
  directiveComment: string | null;
};

export type ReportRound = { id: string; name: string };

export type RegionGroup = { id: string; name: string; items: ReportItem[] };

// ---------- 파일명 규칙 ----------
// 사용자 지정 네이밍(2026-12-16) — 이전 "지역본부용 - {name}.pdf" /
// "본사용(전체).pdf"에서 교체됨. 로컬 CLI와 웹 다운로드 버튼 둘 다 동일하게
// 이 헬퍼를 쓴다.
export function regionReportFileName(regionName: string) {
  return `'26. Post BMS 전수조사 파일럿 리포트_${regionName}.pdf`;
}

export function combinedReportFileName() {
  return `'26. Post BMS 전수조사 파일럿 리포트_종합.pdf`;
}

export function reportZipFileName() {
  return `'26. Post BMS 전수조사 파일럿 리포트.zip`;
}

// ---------- Firestore 조회 ----------
const CLOUDINARY_CLOUD_NAME = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ?? process.env.CLOUDINARY_CLOUD_NAME;

function photoUrl(publicId: string, width?: number) {
  const transform = width ? `w_${width},c_limit,q_auto,f_auto` : "q_auto,f_auto";
  return `https://res.cloudinary.com/${CLOUDINARY_CLOUD_NAME}/image/upload/${transform}/${publicId}`;
}

export async function fetchRoundData(roundId: string): Promise<{ round: ReportRound; items: ReportItem[] }> {
  const roundSnap = await adminDb.collection("rounds").doc(roundId).get();
  if (!roundSnap.exists) throw new Error(`라운드를 찾을 수 없습니다: ${roundId}`);
  const round = roundSnap.data() as { name: string };

  const itemsSnapAll = await adminDb.collection("items").get();
  const roundItemDocs = itemsSnapAll.docs.filter((d) => d.data().roundId === roundId);

  const branchIds = new Set(roundItemDocs.map((d) => d.data().branchId as string));
  const codeIds = new Set(
    roundItemDocs.map((d) => d.data().directiveCodeId as string | null).filter((id): id is string => !!id)
  );

  const [branchDocs, codeDocs] = await Promise.all([
    Promise.all(Array.from(branchIds).map((id) => adminDb.collection("branches").doc(id).get())),
    Promise.all(Array.from(codeIds).map((id) => adminDb.collection("directiveCodes").doc(id).get())),
  ]);
  const branchById = new Map(branchDocs.filter((d) => d.exists).map((d) => [d.id, d.data()!]));
  const codeById = new Map(codeDocs.filter((d) => d.exists).map((d) => [d.id, d.data()!]));

  const regionIds = new Set(Array.from(branchById.values()).map((b) => b.regionId as string));
  const regionDocs = await Promise.all(
    Array.from(regionIds).map((id) => adminDb.collection("regions").doc(id).get())
  );
  const regionById = new Map(regionDocs.filter((d) => d.exists).map((d) => [d.id, d.data()!]));

  const items: ReportItem[] = roundItemDocs.map((d) => {
    const data = d.data();
    const branch = branchById.get(data.branchId);
    const code = data.directiveCodeId ? codeById.get(data.directiveCodeId) : null;
    return {
      id: d.id,
      branchId: data.branchId,
      branchName: branch?.name ?? "-",
      branchType: branch?.branchType ?? "",
      regionId: branch?.regionId ?? null,
      regionName: branch ? (regionById.get(branch.regionId)?.name ?? "-") : "-",
      note: data.note ?? null,
      photoPath: data.photoPath,
      actionPhotoPath: data.actionPhotoPath ?? null,
      actionNote: data.actionNote ?? null,
      directiveCode: code
        ? { label: code.label, description: code.description ?? null, requiresAction: !!code.requiresAction }
        : null,
      directiveComment: data.directiveComment ?? null,
    };
  });

  return { round: { id: roundId, name: round.name }, items };
}

// 지역본부별로 묶고 이름(가나다) 순 정렬 — 지역본부용 PDF 개수/본사용
// 종합본의 지역본부 순서 기준.
export function groupItemsByRegion(items: ReportItem[]): RegionGroup[] {
  const byRegion = new Map<string, RegionGroup>();
  for (const item of items) {
    if (!item.regionId) continue;
    const g = byRegion.get(item.regionId) ?? { id: item.regionId, name: item.regionName, items: [] };
    g.items.push(item);
    byRegion.set(item.regionId, g);
  }
  return Array.from(byRegion.values()).sort((a, b) => a.name.localeCompare(b.name, "ko"));
}

// ---------- HTML 생성 ----------
function escapeHtml(s: string | null | undefined) {
  if (s == null) return "";
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// item의 조치결과 진행 상태 — lib/itemProgress.ts의 deriveItemState와 동일한 규칙.
function deriveState(item: ReportItem): "ACTION_DONE" | "ACTION_PENDING" | null {
  if (!item.directiveCode || !item.directiveCode.requiresAction) return null;
  return item.actionPhotoPath ? "ACTION_DONE" : "ACTION_PENDING";
}

function stateBadgeHtml(item: ReportItem) {
  const state = deriveState(item);
  if (state === "ACTION_DONE") return `<span class="badge badge-done">조치완료</span>`;
  if (state === "ACTION_PENDING") return `<span class="badge badge-pending">조치대기</span>`;
  return `<span class="muted">-</span>`;
}

function directiveHtml(item: ReportItem) {
  if (!item.directiveCode) return `<span class="muted">-</span>`;
  const colorClass = item.directiveCode.requiresAction ? "directive-action" : "directive-ok";
  let html = `<div class="${colorClass}">${escapeHtml(item.directiveCode.label)}</div>`;
  if (item.directiveCode.description) {
    html += `<div class="desc">${escapeHtml(item.directiveCode.description)}</div>`;
  }
  if (item.directiveComment) {
    html += `<div class="comment">${escapeHtml(item.directiveComment)}</div>`;
  }
  return html;
}

function itemRowHtml(item: ReportItem, { showBranchCol }: { showBranchCol: boolean }) {
  return `
    <tr>
      ${showBranchCol ? `<td class="nowrap">${escapeHtml(item.branchName)} <span class="muted">(${escapeHtml(item.branchType)})</span></td>` : ""}
      <td class="photo-cell"><img src="${photoUrl(item.photoPath, 300)}" /></td>
      <td>${escapeHtml(item.note) || `<span class="muted">-</span>`}</td>
      <td>${directiveHtml(item)}</td>
      <td class="photo-cell">
        ${item.actionPhotoPath ? `<img src="${photoUrl(item.actionPhotoPath, 300)}" />${item.actionNote ? `<div class="desc">${escapeHtml(item.actionNote)}</div>` : ""}` : `<span class="muted">-</span>`}
      </td>
      <td class="nowrap">${stateBadgeHtml(item)}</td>
    </tr>`;
}

// 열 너비를 고정폭으로 지정 — 거점마다 별도 <table>을 만드는 구조라
// table-layout이 기본값(auto)이면 거점별 비고/조치지침 텍스트 길이에 따라
// 표마다 열 경계가 달라져 거점 사이에 줄이 들쭉날쭉해 보인다(2026-12-16
// 사용자 지적). <colgroup>+table-layout:fixed로 모든 거점 표가 항상 동일한
// 비율을 쓰도록 고정하고, 비고:조치지침 = 1:2 비율로 맞춘다.
function colgroupHtml({ showBranchCol }: { showBranchCol: boolean }) {
  const cols: [string, number][] = showBranchCol
    ? [["거점명", 10], ["사진", 11], ["비고", 20], ["조치지침", 40], ["조치결과", 13], ["상태", 6]]
    : [["사진", 12], ["비고", 22], ["조치지침", 44], ["조치결과", 14], ["상태", 8]];
  return `<colgroup>${cols.map(([, pct]) => `<col style="width:${pct}%">`).join("")}</colgroup>`;
}

function tableHtml(items: ReportItem[], { showBranchCol }: { showBranchCol: boolean }) {
  return `
    <table>
      ${colgroupHtml({ showBranchCol })}
      <thead>
        <tr>
          ${showBranchCol ? "<th>거점명</th>" : ""}
          <th>제작물 사진</th>
          <th>비고</th>
          <th>조치 지침</th>
          <th>조치 결과</th>
          <th>상태</th>
        </tr>
      </thead>
      <tbody>
        ${items.length === 0 ? `<tr><td colspan="${showBranchCol ? 6 : 5}" class="empty">표시할 항목이 없습니다.</td></tr>` : items.map((i) => itemRowHtml(i, { showBranchCol })).join("")}
      </tbody>
    </table>`;
}

// Kia Signature OTF 3종을 base64 data URI로 인라인한다 — 로컬 Windows
// 폰트 경로(file:///C:/Windows/Fonts/...)에 의존하면 서버(Render, Linux)에서
// 렌더링할 때 폰트가 전혀 적용되지 않으므로, 리포지토리에 커밋해둔
// lib/fonts/*.otf를 항상 읽어 인라인한다(2026-12-16). process.cwd() 기준
// 경로를 쓰는 이유: Next.js가 서버 코드를 번들링해도 `next start`는 저장소
// 전체가 디스크에 남아있는 방식이라 프로젝트 루트 기준 상대경로가 항상
// 유효하다(번들 출력 위치 기준 __dirname은 신뢰할 수 없음).
function fontDataUri(filename: string) {
  const bytes = fs.readFileSync(path.join(process.cwd(), "lib", "fonts", filename));
  return `data:font/otf;base64,${bytes.toString("base64")}`;
}

let cachedCommonStyle: string | null = null;

function commonStyle() {
  if (cachedCommonStyle) return cachedCommonStyle;
  const bold = fontDataUri("KiaSignatureOTFBold.otf");
  const regular = fontDataUri("KiaSignatureOTFRegular.otf");
  const light = fontDataUri("KiaSignatureOTFLight.otf");
  cachedCommonStyle = `
  @font-face { font-family: 'KiaBold'; src: url('${bold}'); }
  @font-face { font-family: 'KiaRegular'; src: url('${regular}'); }
  @font-face { font-family: 'KiaLight'; src: url('${light}'); }
  * { box-sizing: border-box; }
  body { font-family: 'KiaRegular', sans-serif; color: ${DARK}; margin: 0; font-size: 11px; }
  h1, h2, h3 { font-family: 'KiaBold', sans-serif; margin: 0; }
  .cover { page-break-after: always; padding-top: 220px; text-align: center; }
  .cover h1 { font-size: 28px; color: ${DARK}; }
  .cover .subtitle { font-family: 'KiaBold', sans-serif; font-size: 20px; color: ${KIA_ORANGE}; margin-top: 16px; }
  .cover .meta { font-family: 'KiaLight', sans-serif; font-size: 13px; color: ${GRAY}; margin-top: 24px; }
  .toc { page-break-after: always; padding: 24px 32px; }
  .toc h2 { font-size: 20px; margin-bottom: 16px; }
  .toc .toc-root { list-style: none; padding: 0; margin: 0; }
  .toc .toc-root > li { padding: 8px 0; border-bottom: 1px solid #eee; }
  .toc a { color: #1D4ED8; text-decoration: none; font-size: 14px; }
  .toc .toc-l2 { list-style: none; padding: 0; margin: 4px 0 0 16px; }
  .toc .toc-l2 > li { padding: 3px 0; border-bottom: none; }
  .toc .toc-l2 a { font-size: 12.5px; color: #374151; }
  .toc .toc-l3 { list-style: none; padding: 0; margin: 3px 0 0 16px; }
  .toc .toc-l3 > li { padding: 2px 0; border-bottom: none; }
  .toc .toc-l3 a { font-size: 11px; color: #6B7280; }
  .region-section { page-break-before: always; padding: 20px 28px; }
  .region-section h2 { font-size: 18px; border-bottom: 3px solid ${KIA_ORANGE}; padding-bottom: 8px; margin-bottom: 4px; }
  .region-section .group-label { font-family: 'KiaBold', sans-serif; font-size: 13px; color: ${GRAY}; margin: 16px 0 6px; }
  .region-section .branch-label { font-family: 'KiaBold', sans-serif; font-size: 11.5px; color: #333; margin: 10px 0 4px 10px; }
  table { width: 100%; table-layout: fixed; border-collapse: collapse; margin-top: 8px; }
  th, td { border: 1px solid #ddd; padding: 6px 8px; vertical-align: top; text-align: left; font-size: 10.5px; word-break: break-word; overflow-wrap: anywhere; }
  th { background: #f5f5f5; font-family: 'KiaBold', sans-serif; }
  td.photo-cell img { width: 90px; max-width: 100%; height: auto; display: block; }
  td.nowrap { white-space: nowrap; }
  .muted { color: #aaa; }
  .desc { color: #555; font-size: 9.5px; margin-top: 2px; }
  .comment { color: ${KIA_ORANGE}; font-weight: bold; font-size: 10px; margin-top: 3px; }
  .directive-action { color: #B91C1C; font-weight: bold; }
  .directive-ok { color: #15803D; font-weight: bold; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 4px; font-size: 9.5px; font-weight: bold; }
  .badge-pending { background: #FEF3C7; color: #92400E; }
  .badge-done { background: #DCFCE7; color: #166534; }
  .empty { text-align: center; color: #aaa; padding: 30px; }
`;
  return cachedCommonStyle;
}

function nowKST() {
  return new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
}

type BranchEntry = { id: string; name: string; items: ReportItem[] };
type TypeGroup = { type: "지점" | "대리점"; items: ReportItem[]; branches: BranchEntry[] };

// 한 지역본부의 항목을 지점 전체→대리점 전체→거점(지점/대리점 각각의
// 개별 이름)별로 3단계로 나눈다. prefix는 이 지역본부 안에서 쓰는 앵커 id
// 접두사(`region-{regionId}`) — 지역본부용 단독 PDF와 본사용 종합본 PDF가
// 같은 접두사 규칙을 쓰므로, 종합본 안에서도 지역본부별로 겹치지 않는다.
function buildBranchGroups(items: ReportItem[]): TypeGroup[] {
  const types: ("지점" | "대리점")[] = ["지점", "대리점"];
  const groups: TypeGroup[] = [];
  for (const type of types) {
    const typeItems = items.filter((i) => i.branchType === type);
    if (typeItems.length === 0) continue;
    const byBranch = new Map<string, BranchEntry>();
    for (const item of typeItems) {
      if (!byBranch.has(item.branchId)) {
        byBranch.set(item.branchId, { id: item.branchId, name: item.branchName, items: [] });
      }
      byBranch.get(item.branchId)!.items.push(item);
    }
    const branches = Array.from(byBranch.values()).sort((a, b) => a.name.localeCompare(b.name, "ko"));
    groups.push({ type, items: typeItems, branches });
  }
  return groups;
}

function typeDest(prefix: string, type: string) {
  return `${prefix}-${type === "지점" ? "branch" : "agency"}`;
}

function branchDest(prefix: string, branchId: string) {
  return `${prefix}-br-${branchId}`;
}

// 지역본부 섹션의 본문 HTML — 지점(전체)/대리점(전체) 라벨 아래 거점별로
// 소제목+표를 반복한다. 거점별로 이미 소제목을 다는 만큼, 표 안의 "거점명"
// 열은 중복이라 빼고(showBranchCol: false) 사진/비고/조치지침/조치결과/
// 상태만 보여준다.
function regionBodyHtml(items: ReportItem[], prefix: string) {
  const groups = buildBranchGroups(items);
  if (groups.length === 0) {
    return `<p class="empty">표시할 항목이 없습니다.</p>`;
  }
  return groups
    .map((g) => {
      const branchesHtml = g.branches
        .map(
          (b) => `
        <div class="branch-label" id="${branchDest(prefix, b.id)}">${escapeHtml(b.name)} (${b.items.length}건)</div>
        ${tableHtml(b.items, { showBranchCol: false })}`
        )
        .join("");
      return `
    <div class="group-label" id="${typeDest(prefix, g.type)}">${g.type} (${g.items.length}건)</div>
    ${branchesHtml}`;
    })
    .join("");
}

// 지점(전체)/대리점(전체) → 그 안의 거점명들까지 내려가는 2단계 목차
// 링크. 지역본부용 단독 PDF에도, 본사용 종합본 PDF의 지역본부 하위에도
// 똑같이 쓰인다.
function typeTocHtml(prefix: string, groups: TypeGroup[]) {
  return `<ul class="toc-l2">${groups
    .map((g) => {
      const branchLinks = g.branches
        .map((b) => `<li><a href="#${branchDest(prefix, b.id)}">${escapeHtml(b.name)} (${b.items.length}건)</a></li>`)
        .join("");
      return `<li>
        <a href="#${typeDest(prefix, g.type)}">${g.type} (${g.items.length}건)</a>
        <ul class="toc-l3">${branchLinks}</ul>
      </li>`;
    })
    .join("")}</ul>`;
}

// ---------- 지역본부용 HTML(지역본부당 1개 PDF) ----------
export function buildRegionHtml(round: ReportRound, regionName: string, regionId: string, items: ReportItem[]) {
  const prefix = `region-${regionId}`;
  const groups = buildBranchGroups(items);
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>${commonStyle()}</style></head>
<body>
  <div class="cover">
    <h1>BMS 전수조사 결과 아카이브</h1>
    <div class="subtitle">${escapeHtml(regionName)} · 지역본부용</div>
    <div class="meta">${escapeHtml(round.name)} · 생성일시 ${nowKST()}</div>
  </div>
  ${
    groups.length > 0
      ? `<div class="toc">
    <h2>목차</h2>
    ${typeTocHtml(prefix, groups)}
  </div>`
      : ""
  }
  <div class="region-section" style="page-break-before: ${groups.length > 0 ? "always" : "auto"};">
    <h2>${escapeHtml(regionName)}</h2>
    ${regionBodyHtml(items, prefix)}
  </div>
</body></html>`;
}

// ---------- 본사용 HTML(전체 지역본부, 지역본부 순→지점 전체→대리점 전체
// →거점명) ----------
export function buildHqHtml(round: ReportRound, regionGroups: RegionGroup[]) {
  const toc = regionGroups
    .map((g) => {
      const prefix = `region-${g.id}`;
      const groups = buildBranchGroups(g.items);
      return `<li>
        <a href="#region-${g.id}">${escapeHtml(g.name)} (${g.items.length}건)</a>
        ${groups.length > 0 ? typeTocHtml(prefix, groups) : ""}
      </li>`;
    })
    .join("");

  const sections = regionGroups
    .map((g) => {
      return `
    <div class="region-section">
      <h2 id="region-${g.id}">${escapeHtml(g.name)}</h2>
      ${regionBodyHtml(g.items, `region-${g.id}`)}
    </div>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>${commonStyle()}</style></head>
<body>
  <div class="cover">
    <h1>BMS 전수조사 결과 아카이브</h1>
    <div class="subtitle">전체 지역본부 · 본사용</div>
    <div class="meta">${escapeHtml(round.name)} · 생성일시 ${nowKST()}</div>
  </div>
  <div class="toc">
    <h2>목차</h2>
    <ul class="toc-root">${toc}</ul>
  </div>
  ${sections}
</body></html>`;
}

// ---------- PDF 북마크(Outline) 주입 ----------
type NodeSpec = { title: string; dest: string; children?: NodeSpec[] };

// 같은 Parent 아래 이어지는 형제 노드 목록을 만들어 First/Last/Count를
// 반환하는 헬퍼 — 지역본부(최상위)→지점/대리점(중간)→거점명(리프) 3단계
// 전부 이 함수 하나로 재귀 처리한다. children이 있으면 그 노드 아래에 다시
// 같은 구조로 형제 체인을 만들고, 펼쳐진 자기 자신의 Count에 자손 수까지
// 더한다(PDF 뷰어가 기본적으로 펼쳐서 보여주려면 Count가 보이는 자손
// 총합이어야 함).
function buildSiblingChain(
  doc: PDFDocument,
  parentRef: PDFRef,
  nodeSpecs: NodeSpec[]
): { firstRef: PDFRef | null; lastRef: PDFRef | null; count: number } {
  let prevRef: PDFRef | null = null;
  let firstRef: PDFRef | null = null;
  let totalCount = 0;
  for (const spec of nodeSpecs) {
    const dict = doc.context.obj({
      Title: PDFHexString.fromText(spec.title),
      Parent: parentRef,
      Dest: PDFName.of(spec.dest),
    });
    const ref = doc.context.register(dict);

    if (spec.children && spec.children.length > 0) {
      const child = buildSiblingChain(doc, ref, spec.children);
      if (child.firstRef) dict.set(PDFName.of("First"), child.firstRef);
      if (child.lastRef) dict.set(PDFName.of("Last"), child.lastRef);
      dict.set(PDFName.of("Count"), PDFNumber.of(child.count));
      totalCount += child.count;
    }

    if (!firstRef) firstRef = ref;
    if (prevRef) {
      const prevDict = doc.context.lookup(prevRef);
      if (prevDict && "set" in prevDict) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- pdf-lib의 PDFDict에 set이 있음을 알지만 lookup 반환 타입이 넓음
        (prevDict as any).set(PDFName.of("Next"), ref);
      }
      dict.set(PDFName.of("Prev"), prevRef);
    }
    prevRef = ref;
    totalCount += 1;
  }
  return { firstRef, lastRef: prevRef, count: totalCount };
}

function typeNodeSpec(prefix: string, group: TypeGroup): NodeSpec {
  return {
    title: `${group.type} (${group.items.length}건)`,
    dest: typeDest(prefix, group.type),
    children: group.branches.map((b) => ({
      title: `${b.name} (${b.items.length}건)`,
      dest: branchDest(prefix, b.id),
    })),
  };
}

// 이미 메모리에 로드된 PDFDocument에 북마크(탭처럼 섹션을 넘기는 패널)를
// 주입한다 — 파일 I/O는 호출자가 처리하므로(CLI는 파일로, 서버 API는
// Buffer로) 여기서는 doc만 변형한다. named destination 이름
// (region-{id}, ...-branch/-agency, ...-br-{branchId})은 HTML의 각 id와
// 동일해야 Chromium이 만든 /Dests 엔트리를 그대로 재사용할 수 있다(페이지
// 번호 계산 불필요, 2026-10-30 검증, msedge/Chromium 둘 다 동일한 Chromium
// 인쇄 파이프라인을 쓰므로 puppeteer-core+@sparticuz/chromium으로 만든
// PDF에도 동일하게 적용될 것으로 기대 — 2026-12-16 서버 렌더링 도입 시
// 실제 배포 환경에서 재검증 필요). 지역본부용 PDF는 지역본부가 1개뿐이라
// 최상위 지역본부 노드 없이 지점/대리점→거점명 2단계만 최상위에 둔다.
export function injectRegionBookmarksToDoc(
  doc: PDFDocument,
  regionGroups: RegionGroup[],
  { topLevelIsRegion = true }: { topLevelIsRegion?: boolean } = {}
) {
  // 지역본부가 하나도 없으면(라운드에 데이터가 전혀 없는 경우) 주입할
  // 북마크가 없다 — Outlines 딕셔너리의 First/Last를 null로 두면 저장 시
  // "Cannot read properties of null (reading 'sizeInBytes')"로 터지므로
  // 건너뛴다.
  if (regionGroups.length === 0) return;

  const outlinesDict = doc.context.obj({ Type: PDFName.of("Outlines") });
  const outlinesRef = doc.context.register(outlinesDict);

  if (topLevelIsRegion) {
    // 본사용 종합본: 최상위 = 지역본부, 그 아래 지점/대리점, 그 아래 거점명.
    const regionSpecs: NodeSpec[] = regionGroups.map((g) => {
      const prefix = `region-${g.id}`;
      const groups = buildBranchGroups(g.items);
      return {
        title: g.name,
        dest: `region-${g.id}`,
        children: groups.map((grp) => typeNodeSpec(prefix, grp)),
      };
    });
    const { firstRef, lastRef, count } = buildSiblingChain(doc, outlinesRef, regionSpecs);
    if (firstRef) outlinesDict.set(PDFName.of("First"), firstRef);
    if (lastRef) outlinesDict.set(PDFName.of("Last"), lastRef);
    outlinesDict.set(PDFName.of("Count"), PDFNumber.of(count));
  } else {
    // 지역본부용 단독 PDF: 지역본부가 1개뿐이므로 최상위 = 지점/대리점,
    // 그 아래 거점명.
    const g = regionGroups[0];
    const prefix = `region-${g.id}`;
    const groups = buildBranchGroups(g.items);
    const typeSpecs = groups.map((grp) => typeNodeSpec(prefix, grp));
    const { firstRef, lastRef, count } = buildSiblingChain(doc, outlinesRef, typeSpecs);
    if (firstRef) outlinesDict.set(PDFName.of("First"), firstRef);
    if (lastRef) outlinesDict.set(PDFName.of("Last"), lastRef);
    outlinesDict.set(PDFName.of("Count"), PDFNumber.of(count));
  }

  doc.catalog.set(PDFName.of("Outlines"), outlinesRef);
}

// 파일 기반 래퍼(CLI용) — pdfPath를 읽어 북마크를 주입하고 같은 경로에
// 다시 저장한다.
export async function injectRegionBookmarksToFile(
  pdfPath: string,
  regionGroups: RegionGroup[],
  opts: { topLevelIsRegion?: boolean } = {}
) {
  if (regionGroups.length === 0) return;
  const bytes = fs.readFileSync(pdfPath);
  const doc = await PDFDocument.load(bytes);
  injectRegionBookmarksToDoc(doc, regionGroups, opts);
  const outBytes = await doc.save();
  fs.writeFileSync(pdfPath, outBytes);
}

// Buffer 기반 래퍼(서버 API용) — PDF 바이트를 받아 북마크를 주입한 새
// Buffer를 반환한다(원본은 변형하지 않음).
export async function injectRegionBookmarksToBuffer(
  pdfBytes: Buffer | Uint8Array,
  regionGroups: RegionGroup[],
  opts: { topLevelIsRegion?: boolean } = {}
): Promise<Buffer> {
  const doc = await PDFDocument.load(pdfBytes);
  injectRegionBookmarksToDoc(doc, regionGroups, opts);
  const outBytes = await doc.save();
  return Buffer.from(outBytes);
}
