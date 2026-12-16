// 라운드 종료 시 서버 장애 대비 백업용 PDF 아카이브를 생성한다 — 지역본부용
// (지역본부당 1개 PDF) + 본사용(전체 지역본부를 합친 1개 PDF, 지역본부 순→
// 지점 전체→대리점 전체) 두 종류. 웹 버튼은 없다 — 사용자가 "PDF
// 생성해줘"라고 요청할 때 이 스크립트를 실행한다(매뉴얼 PPT를
// npm run build:manualsppt로 만드는 것과 동일한 운영 방식).
//
// 실행: npm run build:roundpdf -- <roundId>
//
// 생성 방식: HTML을 먼저 만들고 msedge.exe --headless --print-to-pdf로
// 변환한다(daily-news-summary 스킬에서 검증된 패턴과 동일). 목차 페이지의
// <a href="#앵커"> 링크는 Chrome/Edge가 자동으로 PDF named destination으로
// 보존하므로 별도 처리가 필요 없다(scripts/_test*.mjs로 직접 검증함,
// 2026-10-30). 북마크(탭처럼 섹션을 넘기는 패널)는 HTML/Chrome만으로는
// 생성되지 않으므로, pdf-lib으로 PDF를 다시 열어 같은 named destination
// 이름을 참조하는 Outline(북마크) 트리를 수동으로 주입한다 — 이 방식은
// 페이지 번호를 따로 계산할 필요가 전혀 없다(named destination이 이미
// 정확한 페이지를 가리키고 있음).
import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { PDFDocument, PDFName, PDFHexString, PDFNumber } from "pdf-lib";
import { regionReportFileName, combinedReportFileName } from "../lib/reportPdf.ts";

const OUT_DIR =
  process.env.TEST_OUT_DIR ??
  "C:\\Onedrive_260729\\Hyundai Motor and Kia\\국내마케팅2팀 - AutoDocs\\35.리테일CX\\10.BMS 관리(판매채널)\\10.현장점검\\전수조사 플랫폼\\라운드 아카이브";

const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const CLOUDINARY_CLOUD_NAME = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ?? process.env.CLOUDINARY_CLOUD_NAME;

const KIA_ORANGE = "#C8102E";
const DARK = "#1A1A1A";
const GRAY = "#666666";

const roundId = process.argv[2];
if (!roundId) {
  console.error("사용법: npm run build:roundpdf -- <roundId> [지역본부명]");
  process.exit(1);
}
// 세번째 인자로 지역본부명을 주면 그 지역본부 하나만 생성한다 — 전체 13개를
// 돌리기 전에 샘플로 1개만 먼저 확인하거나, 특정 지역본부만 다시 뽑고 싶을
// 때 쓴다(2026-12-16).
const onlyRegionName = process.argv[3] ?? null;

const app = initializeApp({
  credential: cert({
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: (process.env.FIREBASE_PRIVATE_KEY ?? "").replace(/\\n/g, "\n"),
  }),
});
const db = getFirestore(app);

function photoUrl(publicId, width) {
  const transform = width ? `w_${width},c_limit,q_auto,f_auto` : "q_auto,f_auto";
  return `https://res.cloudinary.com/${CLOUDINARY_CLOUD_NAME}/image/upload/${transform}/${publicId}`;
}

function escapeHtml(s) {
  if (s == null) return "";
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// item의 조치결과 진행 상태 — lib/itemProgress.ts의 deriveItemState와 동일한 규칙.
function deriveState(item) {
  if (!item.directiveCode || !item.directiveCode.requiresAction) return null;
  return item.actionPhotoPath ? "ACTION_DONE" : "ACTION_PENDING";
}

async function fetchRoundData(roundId) {
  const roundSnap = await db.collection("rounds").doc(roundId).get();
  if (!roundSnap.exists) throw new Error(`라운드를 찾을 수 없습니다: ${roundId}`);
  const round = roundSnap.data();

  const itemsSnapAll = await db.collection("items").get();
  const roundItemDocs = itemsSnapAll.docs.filter((d) => d.data().roundId === roundId);

  const branchIds = new Set(roundItemDocs.map((d) => d.data().branchId));
  const codeIds = new Set(
    roundItemDocs.map((d) => d.data().directiveCodeId).filter((id) => !!id)
  );

  const [branchDocs, codeDocs] = await Promise.all([
    Promise.all(Array.from(branchIds).map((id) => db.collection("branches").doc(id).get())),
    Promise.all(Array.from(codeIds).map((id) => db.collection("directiveCodes").doc(id).get())),
  ]);
  const branchById = new Map(branchDocs.filter((d) => d.exists).map((d) => [d.id, d.data()]));
  const codeById = new Map(codeDocs.filter((d) => d.exists).map((d) => [d.id, d.data()]));

  const regionIds = new Set(Array.from(branchById.values()).map((b) => b.regionId));
  const regionDocs = await Promise.all(
    Array.from(regionIds).map((id) => db.collection("regions").doc(id).get())
  );
  const regionById = new Map(regionDocs.filter((d) => d.exists).map((d) => [d.id, d.data()]));

  const items = roundItemDocs.map((d) => {
    const data = d.data();
    const branch = branchById.get(data.branchId);
    const code = data.directiveCodeId ? codeById.get(data.directiveCodeId) : null;
    return {
      id: d.id,
      branchId: data.branchId,
      branchName: branch?.name ?? "-",
      branchType: branch?.branchType ?? "",
      regionId: branch?.regionId ?? null,
      regionName: branch ? regionById.get(branch.regionId)?.name ?? "-" : "-",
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

  return { round: { id: roundId, ...round }, items, regionById, branchById };
}

function stateBadgeHtml(item) {
  const state = deriveState(item);
  if (state === "ACTION_DONE") return `<span class="badge badge-done">조치완료</span>`;
  if (state === "ACTION_PENDING") return `<span class="badge badge-pending">조치대기</span>`;
  return `<span class="muted">-</span>`;
}

function directiveHtml(item) {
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

function itemRowHtml(item, { showBranchCol }) {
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
// 비율을 쓰도록 고정하고, 비고:조치지침 = 1:2 비율로 맞춘다. showBranchCol이
// true인 경우(현재 호출부는 전부 false이지만 혹시 재사용될 경우 대비)엔
// 거점명 열만큼을 조치지침에서 덜어낸다.
function colgroupHtml({ showBranchCol }) {
  const cols = showBranchCol
    ? [["거점명", 10], ["사진", 11], ["비고", 20], ["조치지침", 40], ["조치결과", 13], ["상태", 6]]
    : [["사진", 12], ["비고", 22], ["조치지침", 44], ["조치결과", 14], ["상태", 8]];
  return `<colgroup>${cols.map(([, pct]) => `<col style="width:${pct}%">`).join("")}</colgroup>`;
}

function tableHtml(items, { showBranchCol }) {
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

const COMMON_STYLE = `
  @font-face { font-family: 'KiaBold'; src: url('file:///C:/Windows/Fonts/KiaSignatureOTFBold.otf'); }
  @font-face { font-family: 'KiaRegular'; src: url('file:///C:/Windows/Fonts/KiaSignatureOTFRegular.otf'); }
  @font-face { font-family: 'KiaLight'; src: url('file:///C:/Windows/Fonts/KiaSignatureOTFLight.otf'); }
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

function nowKST() {
  return new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
}

// 한 지역본부의 항목을 지점 전체→대리점 전체→거점(지점/대리점 각각의
// 개별 이름)별로 3단계로 나눈다. prefix는 이 지역본부 안에서 쓰는 앵커 id
// 접두사(`region-{regionId}`) — 지역본부용 단독 PDF와 본사용 종합본 PDF가
// 같은 접두사 규칙을 쓰므로, 종합본 안에서도 지역본부별로 겹치지 않는다.
// 거점 하위 구분까지 서브링크를 달아달라는 요청으로 branch 레벨까지
// 확장함(2026-12-16) — 이전엔 지점/대리점 "전체"까지만 구분했다.
function buildBranchGroups(items) {
  const types = ["지점", "대리점"];
  const groups = [];
  for (const type of types) {
    const typeItems = items.filter((i) => i.branchType === type);
    if (typeItems.length === 0) continue;
    const byBranch = new Map();
    for (const item of typeItems) {
      if (!byBranch.has(item.branchId)) {
        byBranch.set(item.branchId, { id: item.branchId, name: item.branchName, items: [] });
      }
      byBranch.get(item.branchId).items.push(item);
    }
    const branches = Array.from(byBranch.values()).sort((a, b) => a.name.localeCompare(b.name, "ko"));
    groups.push({ type, items: typeItems, branches });
  }
  return groups;
}

function typeDest(prefix, type) {
  return `${prefix}-${type === "지점" ? "branch" : "agency"}`;
}

function branchDest(prefix, branchId) {
  return `${prefix}-br-${branchId}`;
}

// 지역본부 섹션의 본문 HTML — 지점(전체)/대리점(전체) 라벨 아래 거점별로
// 소제목+표를 반복한다. 거점별로 이미 소제목을 다는 만큼, 표 안의 "거점명"
// 열은 중복이라 빼고(showBranchCol: false) 사진/비고/조치지침/조치결과/
// 상태만 보여준다.
function regionBodyHtml(items, prefix) {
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
function typeTocHtml(prefix, groups) {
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
// 거점이 많으면(수십 개) 목차 없이는 원하는 거점을 찾기 번거로우므로,
// 종합본과 동일하게 이 단독 PDF에도 지점(전체)/대리점(전체)→거점명 목차
// 페이지를 넣는다(2026-12-16).
function buildRegionHtml(round, regionName, regionId, items) {
  const prefix = `region-${regionId}`;
  const groups = buildBranchGroups(items);
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>${COMMON_STYLE}</style></head>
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
// 목차: 지역본부명을 누르면 그 지역본부 섹션 맨 위로, 그 아래 "지점"/
// "대리점" 링크를 누르면 해당 그룹 제목으로, 그 안의 거점명을 누르면 그
// 거점 소제목으로 바로 이동한다(해당 분류/거점이 없으면 링크 자체를
// 만들지 않는다).
function buildHqHtml(round, regionGroups) {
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
<html><head><meta charset="utf-8"><style>${COMMON_STYLE}</style></head>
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

function htmlToPdf(html, outPdfPath) {
  const tmpHtmlPath = outPdfPath.replace(/\.pdf$/, ".tmp.html");
  fs.writeFileSync(tmpHtmlPath, html, "utf8");
  const fileUrl = `file:///${tmpHtmlPath.replace(/\\/g, "/")}`;
  execSync(
    `"${EDGE_PATH}" --headless --disable-gpu --no-pdf-header-footer --allow-file-access-from-files --print-to-pdf="${outPdfPath}" "${fileUrl}"`,
    { stdio: "pipe" }
  );
  if (!process.env.KEEP_TMP_HTML) fs.unlinkSync(tmpHtmlPath);
}

// 같은 Parent 아래 이어지는 형제 노드 목록을 만들어 First/Last/Count를
// 반환하는 헬퍼 — 지역본부(최상위)→지점/대리점(중간)→거점명(리프) 3단계
// 전부 이 함수 하나로 재귀 처리한다. nodeSpecs: [{ title, dest, children? }]
// — children이 있으면 그 노드 아래에 다시 같은 구조로 형제 체인을 만들고,
// 펼쳐진 자기 자신의 Count에 자손 수까지 더한다(PDF 뷰어가 기본적으로
// 펼쳐서 보여주려면 Count가 보이는 자손 총합이어야 함, 2026-12-16 거점명
// 레벨 추가하며 재귀로 확장).
function buildSiblingChain(doc, parentRef, nodeSpecs) {
  let prevRef = null;
  let firstRef = null;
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
      dict.set(PDFName.of("First"), child.firstRef);
      dict.set(PDFName.of("Last"), child.lastRef);
      dict.set(PDFName.of("Count"), PDFNumber.of(child.count));
      totalCount += child.count;
    }

    if (!firstRef) firstRef = ref;
    if (prevRef) {
      const prevDict = doc.context.lookup(prevRef);
      prevDict.set(PDFName.of("Next"), ref);
      dict.set(PDFName.of("Prev"), prevRef);
    }
    prevRef = ref;
    totalCount += 1;
  }
  return { firstRef, lastRef: prevRef, count: totalCount };
}

// 지역본부용/본사용 PDF 둘 다에 북마크(탭처럼 섹션을 넘기는 패널)를
// 주입한다. named destination 이름(region-{id}, ...-branch/-agency,
// ...-br-{branchId})은 HTML의 각 id와 동일해야 Chrome이 만든 /Dests
// 엔트리를 그대로 재사용할 수 있다(페이지 번호 계산 불필요, 2026-10-30
// 검증됨). 지역본부용 PDF는 지역본부가 1개뿐이라 최상위 지역본부 노드
// 없이 지점/대리점→거점명 2단계만 최상위에 둔다(2026-12-16, 거점명
// 레벨까지 서브링크를 달아달라는 요청으로 buildSiblingChain의 children
// 재귀를 그대로 활용해 지점/대리점 노드 아래 거점명 자식을 추가).
async function injectRegionBookmarks(pdfPath, regionGroups, { topLevelIsRegion = true } = {}) {
  // 지역본부가 하나도 없으면(라운드에 데이터가 전혀 없는 경우) 주입할 북마크가
  // 없다 — pdf-lib Outlines 딕셔너리의 First/Last를 null로 설정하면 저장 시
  // "Cannot read properties of null (reading 'sizeInBytes')"로 터지므로 건너뛴다.
  if (regionGroups.length === 0) return;

  const bytes = fs.readFileSync(pdfPath);
  const doc = await PDFDocument.load(bytes);

  const outlinesDict = doc.context.obj({ Type: PDFName.of("Outlines") });
  const outlinesRef = doc.context.register(outlinesDict);

  // 지점/대리점 노드 1개를 그 아래 거점명 자식들과 함께 nodeSpec으로 만든다.
  function typeNodeSpec(prefix, group) {
    return {
      title: `${group.type} (${group.items.length}건)`,
      dest: typeDest(prefix, group.type),
      children: group.branches.map((b) => ({
        title: `${b.name} (${b.items.length}건)`,
        dest: branchDest(prefix, b.id),
      })),
    };
  }

  if (topLevelIsRegion) {
    // 본사용 종합본: 최상위 = 지역본부, 그 아래 지점/대리점, 그 아래 거점명.
    const regionSpecs = regionGroups.map((g) => {
      const prefix = `region-${g.id}`;
      const groups = buildBranchGroups(g.items);
      return {
        title: g.name,
        dest: `region-${g.id}`,
        children: groups.map((grp) => typeNodeSpec(prefix, grp)),
      };
    });
    const { firstRef, lastRef, count } = buildSiblingChain(doc, outlinesRef, regionSpecs);
    outlinesDict.set(PDFName.of("First"), firstRef);
    outlinesDict.set(PDFName.of("Last"), lastRef);
    outlinesDict.set(PDFName.of("Count"), PDFNumber.of(count));
  } else {
    // 지역본부용 단독 PDF: 지역본부가 1개뿐이므로 최상위 = 지점/대리점,
    // 그 아래 거점명.
    const g = regionGroups[0];
    const prefix = `region-${g.id}`;
    const groups = buildBranchGroups(g.items);
    const typeSpecs = groups.map((grp) => typeNodeSpec(prefix, grp));
    const { firstRef, lastRef, count } = buildSiblingChain(doc, outlinesRef, typeSpecs);
    outlinesDict.set(PDFName.of("First"), firstRef);
    outlinesDict.set(PDFName.of("Last"), lastRef);
    outlinesDict.set(PDFName.of("Count"), PDFNumber.of(count));
  }

  doc.catalog.set(PDFName.of("Outlines"), outlinesRef);

  const outBytes = await doc.save();
  fs.writeFileSync(pdfPath, outBytes);
}

async function main() {
  console.log("roundId:", roundId);
  const { round, items } = await fetchRoundData(roundId);
  console.log("라운드:", round.name, "| 전체 건수:", items.length);

  const outDir = path.join(OUT_DIR, round.name);
  fs.mkdirSync(outDir, { recursive: true });

  const byRegion = new Map();
  for (const item of items) {
    if (!item.regionId) continue;
    const list = byRegion.get(item.regionId) ?? { id: item.regionId, name: item.regionName, items: [] };
    list.items.push(item);
    byRegion.set(item.regionId, list);
  }
  let regionGroups = Array.from(byRegion.values()).sort((a, b) => a.name.localeCompare(b.name, "ko"));
  if (onlyRegionName) {
    regionGroups = regionGroups.filter((g) => g.name === onlyRegionName);
    if (regionGroups.length === 0) {
      throw new Error(`해당 지역본부를 찾을 수 없습니다(이 라운드에 항목이 없을 수 있음): ${onlyRegionName}`);
    }
    console.log(`샘플 모드: ${onlyRegionName}만 생성합니다.`);
  }

  // ---------- 지역본부용 PDF들(지역본부당 1개) ----------
  // 파일명 규칙(2026-12-16, 사용자 지정): "'26. Post BMS 전수조사 파일럿
  // 리포트_{지역본부명}.pdf" / "..._종합.pdf" — 웹 다운로드 버튼(app/api/hq/reports)의
  // lib/reportPdf.ts에 있는 regionReportFileName/combinedReportFileName과
  // 동일한 규칙을 여기서도 그대로 쓴다.
  for (const g of regionGroups) {
    const html = buildRegionHtml(round, g.name, g.id, g.items);
    const outPath = path.join(outDir, regionReportFileName(g.name));
    htmlToPdf(html, outPath);
    await injectRegionBookmarks(outPath, [g], { topLevelIsRegion: false });
    console.log("생성:", outPath, "(북마크 포함)");
  }

  // ---------- 본사용 PDF(전체 지역본부 합본) ----------
  const hqHtml = buildHqHtml(round, regionGroups);
  const hqOutPath = path.join(outDir, combinedReportFileName());
  htmlToPdf(hqHtml, hqOutPath);
  await injectRegionBookmarks(hqOutPath, regionGroups);
  console.log("생성:", hqOutPath, "(북마크 포함)");

  console.log("완료.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
