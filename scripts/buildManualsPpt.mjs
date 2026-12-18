// BMS 전수조사 지점/대리점용·지역본부용·본사용 사용설명서 PPT 3종을 생성한다.
// 스크린샷은 scripts/pptManuals/captureScreenshots.mjs로 사전에 캡처해
// scripts/pptManuals/screenshots/{branch|region|hq}/에 저장되어 있어야 한다.
// 실행: npm run build:manualsppt
import pptxgen from "pptxgenjs";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHOT_DIR = path.join(__dirname, "pptManuals", "screenshots");

const OUT_DIR =
  "C:\\Onedrive_260729\\Hyundai Motor and Kia\\국내마케팅2팀 - AutoDocs\\35.리테일CX\\10.BMS 관리(판매채널)\\10.현장점검\\전수조사 플랫폼";

const FONT_BOLD = "기아 시그니처 OTF Bold";
const FONT_REGULAR = "기아 시그니처 OTF Regular";
const FONT_LIGHT = "기아 시그니처 OTF Light";

const KIA_ORANGE = "C8102E";
const DARK = "1A1A1A";
const GRAY = "666666";
const HIGHLIGHT_RED = "FF2D2D";

const app = initializeApp({
  credential: cert({
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: (process.env.FIREBASE_PRIVATE_KEY ?? "").replace(/\\n/g, "\n"),
  }),
});
const db = getFirestore(app);

const roundSnap = await db.collection("rounds").where("status", "==", "진행중").limit(1).get();
let directiveCodes = [];
if (!roundSnap.empty) {
  const roundId = roundSnap.docs[0].id;
  const codesSnap = await db
    .collection("directiveCodes")
    .where("roundId", "==", roundId)
    .orderBy("orderNo", "asc")
    .get();
  directiveCodes = codesSnap.docs.map((d) => d.data());
}

function shot(sub, file) {
  const p = path.join(SHOT_DIR, sub, file);
  if (!fs.existsSync(p)) {
    throw new Error(`스크린샷이 없습니다: ${p}`);
  }
  return p;
}

// ---------- 재사용 슬라이드 함수 ----------

function newDeck() {
  const pptx = new pptxgen();
  pptx.defineLayout({ name: "WIDE", width: 13.333, height: 7.5 });
  pptx.layout = "WIDE";
  return pptx;
}

function addTitleSlide(pptx, { manualTitle, subtitle }) {
  const slide = pptx.addSlide();
  slide.background = { color: "FFFFFF" };
  slide.addText("BMS 전수조사 사용설명서", {
    x: 0.8, y: 2.3, w: 11.7, h: 1,
    fontFace: FONT_BOLD, fontSize: 36, color: DARK,
  });
  slide.addText(manualTitle, {
    x: 0.8, y: 3.2, w: 11.7, h: 0.8,
    fontFace: FONT_BOLD, fontSize: 28, color: KIA_ORANGE,
  });
  slide.addText(subtitle, {
    x: 0.8, y: 4.1, w: 11.7, h: 0.6,
    fontFace: FONT_LIGHT, fontSize: 16, color: GRAY,
  });
  slide.addText(
    `업데이트: ${new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}`,
    { x: 0.8, y: 6.8, w: 11.7, h: 0.4, fontFace: FONT_REGULAR, fontSize: 11, color: GRAY }
  );
}

// 타이틀 슬라이드 바로 뒤, 전체 흐름 슬라이드보다 앞에 넣는 공지 슬라이드.
// 서버 최초 진입 지연과 새로고침 버튼 안내를 눈에 잘 띄게 강조한다.
function addNoticeSlide(pptx) {
  const slide = pptx.addSlide();
  slide.background = { color: "FFF4F2" };
  slide.addShape(pptx.ShapeType.roundRect, {
    x: 0.8, y: 0.9, w: 11.7, h: 5.7,
    fill: { color: "FFFFFF" }, line: { color: KIA_ORANGE, width: 2.5 },
  });
  slide.addText("꼭 읽어주세요", {
    x: 1.3, y: 1.3, w: 10.7, h: 0.7,
    fontFace: FONT_BOLD, fontSize: 24, color: KIA_ORANGE,
  });

  const notices = [
    {
      icon: "⏱",
      text: "서버 상태에 따라 매일 최초 진입 시 30초~1분 정도가 소요될 수 있습니다.",
    },
    {
      icon: "🔄",
      text: "페이지 상태 업데이트는 필요시 우측 상단의 새로고침 버튼을 눌러주세요.",
    },
  ];
  let y = 2.4;
  notices.forEach((n) => {
    slide.addText(n.icon, {
      x: 1.3, y, w: 0.8, h: 1.1, fontFace: FONT_BOLD, fontSize: 32, align: "center", valign: "top",
    });
    slide.addText(n.text, {
      x: 2.3, y, w: 9.4, h: 1.1,
      fontFace: FONT_BOLD, fontSize: 20, color: DARK, lineSpacing: 28, valign: "top",
    });
    y += 1.7;
  });
}

function addOverviewSlide(pptx, { bodyLines, diagramRole }) {
  const slide = pptx.addSlide();
  slide.addText("전체 흐름 한눈에 보기", {
    x: 0.5, y: 0.4, w: 12.3, h: 0.6, fontFace: FONT_BOLD, fontSize: 26, color: DARK,
  });

  const roles = [
    { key: "branch", label: "지점/대리점" },
    { key: "region", label: "지역본부" },
    { key: "hq", label: "본사" },
  ];
  const boxW = 3.2, boxH = 1.3, gap = 0.9, startX = 0.9, y = 1.5;
  roles.forEach((r, i) => {
    const x = startX + i * (boxW + gap);
    const isMe = r.key === diagramRole;
    slide.addShape(pptx.ShapeType.roundRect, {
      x, y, w: boxW, h: boxH,
      fill: { color: isMe ? "FFF4F2" : "F5F5F5" },
      line: { color: isMe ? KIA_ORANGE : "CCCCCC", width: isMe ? 3 : 1 },
    });
    slide.addText(r.label, {
      x, y, w: boxW, h: boxH, align: "middle", valign: "middle",
      fontFace: isMe ? FONT_BOLD : FONT_REGULAR,
      fontSize: 20, color: isMe ? KIA_ORANGE : DARK, align: "center",
    });
    if (isMe) {
      slide.addText("나는 여기", {
        x, y: y + boxH + 0.05, w: boxW, h: 0.3, align: "center",
        fontFace: FONT_BOLD, fontSize: 12, color: KIA_ORANGE,
      });
    }
    if (i < roles.length - 1) {
      slide.addText("→", {
        x: x + boxW, y, w: gap, h: boxH, align: "center", valign: "middle",
        fontFace: FONT_BOLD, fontSize: 24, color: GRAY,
      });
    }
  });

  slide.addText(
    bodyLines.map((b) => ({ text: b, options: { bullet: { code: "2022" }, breakLine: true } })),
    {
      x: 0.6, y: 3.3, w: 12.1, h: 3.6,
      fontFace: FONT_REGULAR, fontSize: 16, color: DARK,
      lineSpacing: 28, paraSpaceAfter: 10,
    }
  );
}

function addStepSlide(pptx, { stepNo, title, screenshotPath, instructionText, calloutText }) {
  const slide = pptx.addSlide();
  slide.addText(title, {
    x: 0.5, y: 0.3, w: 12.3, h: 0.6, fontFace: FONT_BOLD, fontSize: 24, color: DARK,
  });

  const imgX = 0.5, imgY = 1.1, imgW = 7.6, imgH = 5.85;
  slide.addShape(pptx.ShapeType.rect, {
    x: imgX - 0.03, y: imgY - 0.03, w: imgW + 0.06, h: imgH + 0.06,
    fill: { color: "FFFFFF" }, line: { color: "DDDDDD", width: 1 },
  });
  slide.addImage({
    path: screenshotPath, x: imgX, y: imgY, w: imgW, h: imgH,
    sizing: { type: "contain", w: imgW, h: imgH },
  });

  const rightX = 8.4, rightW = 4.4;
  slide.addShape(pptx.ShapeType.ellipse, {
    x: rightX, y: 1.1, w: 0.7, h: 0.7,
    fill: { color: DARK }, line: { type: "none" },
  });
  slide.addText(String(stepNo), {
    x: rightX, y: 1.1, w: 0.7, h: 0.7, align: "center", valign: "middle",
    fontFace: FONT_BOLD, fontSize: 22, color: "FFFFFF",
  });

  slide.addText(instructionText, {
    x: rightX, y: 2.0, w: rightW, h: 3.0,
    fontFace: FONT_REGULAR, fontSize: 18, color: DARK, lineSpacing: 26,
  });

  if (calloutText) {
    slide.addShape(pptx.ShapeType.roundRect, {
      x: rightX, y: 5.2, w: rightW, h: 1.5,
      fill: { color: "FFF4F2" }, line: { color: HIGHLIGHT_RED, width: 1.5 },
    });
    slide.addText(calloutText, {
      x: rightX + 0.2, y: 5.3, w: rightW - 0.4, h: 1.3,
      fontFace: FONT_REGULAR, fontSize: 13, color: KIA_ORANGE, lineSpacing: 18, valign: "middle",
    });
  }
}

// 지점/대리점용 모바일 스크린샷(세로 390:844 비율)에 맞춘 스텝 슬라이드.
// addStepSlide와 같은 톤(제목/번호뱃지/콜아웃)을 유지하되, 이미지 박스를
// 좁고 긴 세로형으로 바꾸고 사진을 왼쪽, 설명을 오른쪽에 넓게 배치한다.
function addMobileStepSlide(pptx, { stepNo, title, screenshotPath, instructionText, calloutText }) {
  const slide = pptx.addSlide();
  slide.addText(title, {
    x: 0.5, y: 0.3, w: 12.3, h: 0.6, fontFace: FONT_BOLD, fontSize: 24, color: DARK,
  });

  const imgX = 0.6, imgY = 1.0, imgW = 3.6, imgH = 6.0;
  slide.addShape(pptx.ShapeType.rect, {
    x: imgX - 0.03, y: imgY - 0.03, w: imgW + 0.06, h: imgH + 0.06,
    fill: { color: "FFFFFF" }, line: { color: "DDDDDD", width: 1 },
  });
  slide.addImage({
    path: screenshotPath, x: imgX, y: imgY, w: imgW, h: imgH,
    sizing: { type: "contain", w: imgW, h: imgH },
  });

  const rightX = 4.8, rightW = 8.0;
  slide.addShape(pptx.ShapeType.ellipse, {
    x: rightX, y: 1.1, w: 0.7, h: 0.7,
    fill: { color: DARK }, line: { type: "none" },
  });
  slide.addText(String(stepNo), {
    x: rightX, y: 1.1, w: 0.7, h: 0.7, align: "center", valign: "middle",
    fontFace: FONT_BOLD, fontSize: 22, color: "FFFFFF",
  });

  slide.addText(instructionText, {
    x: rightX, y: 2.0, w: rightW, h: 3.0,
    fontFace: FONT_REGULAR, fontSize: 18, color: DARK, lineSpacing: 26,
  });

  if (calloutText) {
    slide.addShape(pptx.ShapeType.roundRect, {
      x: rightX, y: 5.2, w: rightW, h: 1.5,
      fill: { color: "FFF4F2" }, line: { color: HIGHLIGHT_RED, width: 1.5 },
    });
    slide.addText(calloutText, {
      x: rightX + 0.2, y: 5.3, w: rightW - 0.4, h: 1.3,
      fontFace: FONT_REGULAR, fontSize: 13, color: KIA_ORANGE, lineSpacing: 18, valign: "middle",
    });
  }
}

// "사진 등록하는 두 가지 방법" — 스크린샷 없는 순수 설명 슬라이드. 지점/
// 대리점용 매뉴얼에서 오버뷰 뒤, 첫 스텝 전에 삽입한다.
function addTwoWaysSlide(pptx) {
  const slide = pptx.addSlide();
  slide.addText("사진 등록하는 두 가지 방법", {
    x: 0.5, y: 0.4, w: 12.3, h: 0.6, fontFace: FONT_BOLD, fontSize: 26, color: DARK,
  });

  const boxW = 5.6, boxH = 4.3, gap = 0.5, startX = 0.9, y = 1.5;
  const ways = [
    {
      heading: "방법 ① 그 자리에서 촬영",
      body: "매장을 돌면서 제작물을 하나씩 찍어서 바로 등록해요.\n\n\"사진 촬영\" 버튼 → 찍기 → 등록, 반복하면 돼요.",
    },
    {
      heading: "방법 ② 미리 찍어두고 한번에",
      body: "휴대폰 카메라로 매장 안 제작물을 전부 먼저 찍어두세요.\n\n그 다음 \"갤러리에서 선택\" 버튼으로 여러 장을 한꺼번에 골라 한번에 등록! 비고(설명)는 나중에 표에서 사진마다 따로 채우면 돼요.",
    },
  ];
  ways.forEach((w, i) => {
    const x = startX + i * (boxW + gap);
    slide.addShape(pptx.ShapeType.roundRect, {
      x, y, w: boxW, h: boxH,
      fill: { color: i === 0 ? "FFF4F2" : "F0F7FF" },
      line: { color: i === 0 ? KIA_ORANGE : "2563EB", width: 2 },
    });
    slide.addText(w.heading, {
      x: x + 0.3, y: y + 0.3, w: boxW - 0.6, h: 0.6,
      fontFace: FONT_BOLD, fontSize: 18, color: i === 0 ? KIA_ORANGE : "1D4ED8",
    });
    slide.addText(w.body, {
      x: x + 0.3, y: y + 1.0, w: boxW - 0.6, h: boxH - 1.3,
      fontFace: FONT_REGULAR, fontSize: 14, color: DARK, lineSpacing: 22,
    });
  });

  slide.addText("둘 다 결과는 똑같아요 — 편한 방법으로 하세요.", {
    x: 0.9, y: y + boxH + 0.3, w: boxW * 2 + gap, h: 0.5, align: "center",
    fontFace: FONT_BOLD, fontSize: 16, color: GRAY,
  });
}

// "제작물 삭제하기" 안내 — 3개 매뉴얼 전부에 역할별 문구로 추가. 지점용은
// 모바일 레이아웃(addMobileStepSlide), 지역본부/본사용은 데스크탑
// 레이아웃(addStepSlide)을 그대로 재사용한다.
function addDeleteInfoSlide(pptx, { mobile, screenshotPath, instructionText }) {
  const fn = mobile ? addMobileStepSlide : addStepSlide;
  fn(pptx, {
    stepNo: "✕",
    title: "제작물 삭제하기",
    screenshotPath,
    instructionText,
    calloutText: null,
  });
}

// 1단계/2단계 구분용 겉표지 슬라이드. 큰 숫자 원 + "N단계" 라벨 + 제목 +
// 이 단계가 무엇을 하는 단계인지 설명을 담는다.
function addSectionCoverSlide(pptx, { sectionNo, title, description }) {
  const slide = pptx.addSlide();
  slide.background = { color: "FFFFFF" };
  slide.addShape(pptx.ShapeType.roundRect, {
    x: 0.8, y: 2.1, w: 2.0, h: 2.0, rectRadius: 0.2,
    fill: { color: KIA_ORANGE }, line: { type: "none" },
  });
  slide.addText(String(sectionNo), {
    x: 0.8, y: 2.1, w: 2.0, h: 2.0, align: "center", valign: "middle",
    fontFace: FONT_BOLD, fontSize: 60, color: "FFFFFF",
  });
  slide.addText(`${sectionNo}단계`, {
    x: 3.1, y: 2.25, w: 9.4, h: 0.5,
    fontFace: FONT_BOLD, fontSize: 18, color: KIA_ORANGE,
  });
  slide.addText(title, {
    x: 3.1, y: 2.75, w: 9.4, h: 1.1,
    fontFace: FONT_BOLD, fontSize: 36, color: DARK,
  });
  slide.addText(description, {
    x: 0.8, y: 4.7, w: 11.7, h: 2.2,
    fontFace: FONT_REGULAR, fontSize: 16, color: GRAY, lineSpacing: 26,
  });
}

function addLockCascadeSlide(pptx, { heading, rules }) {
  const slide = pptx.addSlide();
  slide.addText(heading, {
    x: 0.5, y: 0.4, w: 12.3, h: 0.6, fontFace: FONT_BOLD, fontSize: 26, color: DARK,
  });

  const tiers = ["본사", "지역본부", "지점/대리점"];
  const boxW = 7, boxH = 1.0, x = 3.2, startY = 1.5, gapY = 0.55;
  tiers.forEach((t, i) => {
    const y = startY + i * (boxH + gapY);
    slide.addShape(pptx.ShapeType.roundRect, {
      x, y, w: boxW, h: boxH,
      fill: { color: i === 0 ? "FFF4F2" : "F5F5F5" },
      line: { color: i === 0 ? KIA_ORANGE : "CCCCCC", width: i === 0 ? 2.5 : 1 },
    });
    slide.addText(t, {
      x, y, w: boxW, h: boxH, align: "center", valign: "middle",
      fontFace: FONT_BOLD, fontSize: 20, color: i === 0 ? KIA_ORANGE : DARK,
    });
    if (i < tiers.length - 1) {
      slide.addText("↓", {
        x, y: y + boxH, w: boxW, h: gapY, align: "center", valign: "middle",
        fontFace: FONT_BOLD, fontSize: 20, color: GRAY,
      });
    }
  });

  slide.addText(
    rules.map((r) => ({ text: r, options: { bullet: { code: "2022" }, breakLine: true } })),
    {
      x: 0.6, y: 5.2, w: 12.1, h: 1.9,
      fontFace: FONT_BOLD, fontSize: 16, color: KIA_ORANGE, lineSpacing: 24, paraSpaceAfter: 6,
    }
  );
}

function addDirectiveTableSlide(pptx, { codes }) {
  const slide = pptx.addSlide();
  slide.addText("참고: 처리 지침 코드 전체 목록", {
    x: 0.5, y: 0.4, w: 12.3, h: 0.6, fontFace: FONT_BOLD, fontSize: 24, color: DARK,
  });
  if (codes.length === 0) {
    slide.addText("진행중인 라운드의 처리지침 코드가 없습니다.", {
      x: 0.5, y: 1.5, w: 12, h: 0.5, fontFace: FONT_REGULAR, fontSize: 13, color: GRAY,
    });
    return;
  }
  const header = [
    { text: "코드", options: { fontFace: FONT_BOLD, fontSize: 11, color: "FFFFFF", fill: { color: DARK } } },
    { text: "처리 내용", options: { fontFace: FONT_BOLD, fontSize: 11, color: "FFFFFF", fill: { color: DARK } } },
    { text: "조치 필요", options: { fontFace: FONT_BOLD, fontSize: 11, color: "FFFFFF", fill: { color: DARK } } },
  ];
  const rows = codes.map((c) => [
    { text: c.label, options: { fontFace: FONT_BOLD, fontSize: 12, color: KIA_ORANGE } },
    { text: c.description ?? "-", options: { fontFace: FONT_REGULAR, fontSize: 11 } },
    {
      text: c.requiresAction ? "필요" : "불필요",
      options: { fontFace: FONT_REGULAR, fontSize: 11, color: c.requiresAction ? "C8102E" : "2E7D32" },
    },
  ]);
  slide.addTable([header, ...rows], {
    x: 0.5, y: 1.3, w: 12.3, colW: [2.2, 8.6, 1.5],
    border: { type: "solid", color: "DDDDDD", pt: 0.5 }, rowH: 0.65, valign: "middle", autoPage: false,
  });
}

function addClosingSlide(pptx, { contactText }) {
  const slide = pptx.addSlide();
  slide.background = { color: "FFFFFF" };
  slide.addText("수고하셨습니다!", {
    x: 0.8, y: 2.8, w: 11.7, h: 1, fontFace: FONT_BOLD, fontSize: 32, color: DARK,
  });
  slide.addText(contactText, {
    x: 0.8, y: 3.8, w: 11.7, h: 1.2, fontFace: FONT_REGULAR, fontSize: 15, color: GRAY, lineSpacing: 24,
  });
}

function buildManual({
  manualTitle,
  subtitle,
  diagramRole,
  overviewBullets,
  mobileSteps = false,
  includeNotice = false,
  sections,
  lockCascade,
  includeDirectiveTable,
  outFile,
}) {
  const pptx = newDeck();
  const stepFn = mobileSteps ? addMobileStepSlide : addStepSlide;
  addTitleSlide(pptx, { manualTitle, subtitle });
  if (includeNotice) addNoticeSlide(pptx);
  addOverviewSlide(pptx, { bodyLines: overviewBullets, diagramRole });
  for (const section of sections) {
    addSectionCoverSlide(pptx, {
      sectionNo: section.sectionNo,
      title: section.title,
      description: section.description,
    });
    if (section.includeTwoWays) addTwoWaysSlide(pptx);
    for (const s of section.steps) {
      stepFn(pptx, {
        stepNo: s.stepNo,
        title: s.title,
        screenshotPath: shot(diagramRole, s.file),
        instructionText: s.instruction,
        calloutText: s.callout,
      });
    }
    if (section.deleteInfo) {
      addDeleteInfoSlide(pptx, {
        mobile: mobileSteps,
        screenshotPath: shot(diagramRole, section.deleteInfo.file),
        instructionText: section.deleteInfo.instruction,
      });
    }
  }
  addLockCascadeSlide(pptx, lockCascade);
  if (includeDirectiveTable) addDirectiveTableSlide(pptx, { codes: directiveCodes });
  addClosingSlide(pptx, { contactText: "화면이 이상하거나 안 될 때는 본사 국내마케팅2팀 담당자에게 문의해주세요." });
  return pptx.writeFile({ fileName: path.join(OUT_DIR, outFile) });
}

// ---------- 지점/대리점용 ----------

const branchSection1Steps = [
  { stepNo: 1, file: "01_region_select.png", title: "링크로 들어가기", instruction: "① 받은 링크를 누르면 이 화면이 보여요. 내가 \"지점\"인지 \"대리점\"인지 눌러주세요.", callout: "빨간 테두리 버튼을 누르세요." },
  { stepNo: 2, file: "02_branch_search.png", title: "내 지점/대리점 찾기", instruction: "② 검색창에 매장 이름을 쓰면 빠르게 찾을 수 있어요. 목록에서 내 매장을 눌러주세요.", callout: "검색하거나 목록에서 바로 선택하세요." },
  { stepNo: 3, file: "02b_code_verify_modal.png", title: "지점/대리점 코드 입력하기", instruction: "매장을 선택하면 코드 입력창이 떠요. 엉뚱한 매장으로 잘못 들어가는 걸 막기 위한 절차예요 — 우리 매장의 코드를 입력해주세요(대소문자 구분 없음).", callout: "코드 입력칸을 누르세요." },
  { stepNo: 4, file: "02c_code_verify_filled.png", title: "코드 확인하기", instruction: "코드를 입력했으면 \"확인\" 버튼을 눌러주세요. 코드가 맞으면 바로 매장 화면으로 들어가요.", callout: "확인 버튼을 누르세요." },
  { stepNo: 5, file: "03_branch_home.png", title: "작업 화면 살펴보기", instruction: "모바일에서는 세로 카드 형태로 보여요. 카드마다 사진, 비고, 처리 지침, 처리 결과가 다 들어있고, 맨 아래 항상 \"새 제작물\" 카드가 있어요.", callout: null },
  { stepNo: 6, file: "04_add_item_card.png", title: "사진 등록하기 ①", instruction: "③ 맨 아래 \"+ 사진으로 등록하기\" 카드를 누르면 새 제작물을 등록할 수 있어요.", callout: "이 카드를 누르세요." },
  { stepNo: 7, file: "05_modal_two_buttons.png", title: "사진 등록하기 ②", instruction: "④ \"사진 촬영\"과 \"갤러리에서 선택\" 두 버튼 중 하나를 골라주세요. 바로 앞 페이지에서 두 방법을 자세히 설명했어요.", callout: "사진 선택 버튼을 누르세요." },
  { stepNo: 8, file: "06_modal_camera_selected.png", title: "사진 등록하기 ③ — 방법① 촬영", instruction: "\"사진 촬영\"으로 1장을 찍으면 이렇게 선택됨이 보여요. \"등록\" 버튼을 누르면 바로 올라가요.", callout: "등록 버튼을 누르세요." },
  { stepNo: 9, file: "07_item_added_single.png", title: "등록 확인하기", instruction: "등록이 끝나면 카드 목록에 새 사진이 바로 보여요. 등록이 잘 됐는지 확인해보세요.", callout: null },
  { stepNo: 10, file: "08_modal_gallery_multiple.png", title: "사진 등록하기 — 방법② 여러장", instruction: "\"갤러리에서 선택\"으로 미리 찍어둔 여러 장을 한꺼번에 고르면, \"N장 선택됨\"이라고 보여요. 모두 같은 비고로 한번에 등록돼요.", callout: "여러 장을 골라보세요." },
  { stepNo: 11, file: "09_items_added_multiple.png", title: "여러 장이 한번에 등록됐어요", instruction: "방법②로 올리면 여러 장이 한꺼번에 카드로 추가돼요. 비고는 아직 비어있는데, 나중에 하나씩 채우면 돼요.", callout: null },
  { stepNo: 12, file: "10_note_edit_after.png", title: "나중에 비고 채우기", instruction: "⑤ 각 카드의 비고 칸을 눌러 직접 입력하면 바로 저장돼요. 방법②로 올린 사진들도 이렇게 하나씩 설명을 채워주세요.", callout: "비고 칸을 눌러 입력하세요." },
  { stepNo: 13, file: "12_submission_close_button.png", title: "제작물 전송 마감하기", instruction: "⑥ 사진을 다 올렸다면 \"제작물 전송 마감\" 버튼을 눌러주세요. 이렇게 해야 지역본부가 내가 다 끝낸 걸 알 수 있어요.", callout: "제작물 전송 마감 버튼을 누르세요." },
  { stepNo: 14, file: "13_submission_closed_self.png", title: "마감하면 버튼이 바뀌어요", instruction: "마감을 누르면 그 버튼이 \"제작물 전송 마감 완료\"로 바뀌면서 회색이 돼요(①). 옆의 \"제작물 전송 수정\" 버튼(②)이 대신 눌러질 수 있게 바뀌니, 혹시 실수로 마감했거나 더 올릴 사진이 있으면 이 버튼을 눌러 다시 고치세요.", callout: null },
  { stepNo: 15, file: "14_region_closed_badge.png", title: "지역본부가 마감하면", instruction: "지역본부가 확인을 마치고 마감하면, 마감/수정 두 버튼이 모두 회색으로 바뀌고 옆에 \"지역본부에서 마감하여 수정할 수 없습니다. 수정이 필요할 경우 지역본부에 문의하세요\"라는 안내가 보여요. 이제 저는 더 못 고쳐요 — 수정이 필요하면 지역본부에 직접 연락하세요.", callout: null },
  { stepNo: 16, file: "15_hq_closed_badge.png", title: "본사가 마감하면", instruction: "본사까지 마감하면 똑같이 두 버튼이 회색으로 바뀌고, 이번엔 \"본사에서 마감하여 수정할 수 없습니다. 수정이 필요할 경우 본사에 문의하세요\"라고 안내돼요. 더는 등록도 수정도 할 수 없어요. 이 버튼은 2단계(조치결과 입력)에서도 화면 위쪽에 계속 보여요 — 혹시 빠뜨린 제작물이 있으면 그때도 추가로 등록할 수 있어요.", callout: null },
];

const branchSection2Steps = [
  { stepNo: 1, file: "16_directive_pending.png", title: "조치 지침이 도착했어요", instruction: "본사가 어떤 제작물을 어떻게 할지 \"조치 지침\"을 정해주면, 조치가 필요한 항목은 주황색 \"조치대기\" 뱃지로 표시돼요. 지침 글씨가 빨간색으로 강조돼서 눈에 잘 띄어요.", callout: null },
  { stepNo: 2, file: "24_comment_visible.png", title: "본사가 남긴 코멘트 확인하기", instruction: "지침 아래에 본사가 직접 남긴 코멘트가 빨간색 굵은 글씨로 보일 때가 있어요. 처리할 때 참고할 추가 설명이니 꼭 읽어보세요.", callout: null },
  { stepNo: 3, file: "17_action_upload_button.png", title: "조치결과 올리기 ①", instruction: "⑦ \"조치결과 사진 올리기\" 버튼을 눌러서, 지침대로 처리한 뒤의 사진을 올려주세요.", callout: "조치결과 올리기 버튼을 누르세요." },
  { stepNo: 4, file: "18_action_modal_two_buttons.png", title: "조치결과 올리기 ②", instruction: "조치결과도 \"사진 촬영\"/\"갤러리에서 선택\" 두 버튼으로 똑같이 올릴 수 있어요. (조치결과는 1장만 올려요)", callout: "사진 선택 버튼을 누르세요." },
  { stepNo: 5, file: "19_action_done_badge.png", title: "조치완료!", instruction: "초록색 \"조치완료\" 뱃지로 바뀌면 그 항목은 끝난 거예요.", callout: null },
  { stepNo: 6, file: "25_both_buttons_visible.png", title: "두 버튼이 같이 보여요", instruction: "이 단계에서는 1단계 버튼(회색 \"본사 제작물 전송 마감\", ①)과 2단계 \"조치결과 입력 마감\" 버튼(②)이 화면에 같이 보일 수 있어요. 새 제작물이 또 생기면 1단계 쪽을, 조치가 필요한 항목이 있으면 2단계 쪽을 그대로 쓰면 돼요.", callout: null },
  { stepNo: 7, file: "20_action_close_button.png", title: "조치결과 입력 마감하기", instruction: "⑧ 조치가 필요한 항목을 전부 \"조치완료\"로 처리했다면 \"조치결과 입력 마감\" 버튼을 눌러주세요. 조치가 필요한 항목이 하나도 없다면 바로 마감 버튼을 눌러도 돼요.", callout: "조치결과 입력 마감 버튼을 누르세요." },
  { stepNo: 8, file: "20b_action_closed_self.png", title: "마감하면 버튼이 바뀌어요", instruction: "제작물 전송과 똑같은 방식이에요 — 마감을 누르면 \"조치결과 입력 마감 완료\"(①)로 바뀌며 회색이 되고, 옆의 \"조치결과 입력 수정\" 버튼(②)이 대신 눌러질 수 있게 바뀌어요.", callout: null },
  { stepNo: 9, file: "21_action_region_closed.png", title: "지역본부가 조치결과를 마감하면", instruction: "지역본부가 마감하면 두 버튼이 모두 회색이 되고 \"지역본부에서 마감하여 수정할 수 없습니다. 수정이 필요할 경우 지역본부에 문의하세요\"라고 안내돼요. 더 이상 조치결과 사진을 올릴 수 없어요.", callout: null },
  { stepNo: 10, file: "22_action_hq_closed.png", title: "본사가 조치결과까지 마감하면", instruction: "본사까지 마감하면 \"본사에서 마감하여 수정할 수 없습니다. 수정이 필요할 경우 본사에 문의하세요\"로 바뀌어요. 이 라운드의 모든 작업이 끝난 거예요.", callout: null },
  { stepNo: 11, file: "23_refresh_button_blue.png", title: "화면이 자동으로 바뀌지 않아요", instruction: "지역본부나 본사가 마감/지침을 바꿔도 내 화면엔 바로 안 보여요. 위쪽 파란색 \"새로고침\" 버튼을 직접 눌러야 최신 내용이 보여요.", callout: "새로고침 버튼을 누르세요." },
];

await buildManual({
  manualTitle: "지점/대리점용",
  subtitle: "제작물 사진 등록부터 조치결과 올리기까지",
  diagramRole: "branch",
  mobileSteps: true,
  includeNotice: true,
  overviewBullets: [
    "나(지점/대리점)는 매장 안 제작물 사진을 찍어서 올리는 역할이에요.",
    "크게 1단계(제작물 입력) → 2단계(조치결과 입력) 두 단계로 진행돼요.",
    "내가 다 올리면 → 지역본부가 확인하고 → 본사가 최종 확인을 해요.",
    "본사가 \"조치 지침\"을 정해주면, 조치가 필요한 항목에는 조치결과 사진도 올려야 해요.",
    "마감 버튼을 누르면 \"~마감 완료\"로 바뀌고, 옆의 \"수정\" 버튼이 대신 활성화돼요 — 마감했는지 한눈에 확인할 수 있어요.",
  ],
  sections: [
    {
      sectionNo: 1,
      title: "제작물 입력",
      description: "매장 안 제작물(현수막/포스터/배너 등) 사진을 찍어서 올리고, 다 올렸으면 \"제작물 전송 마감\" 버튼으로 지역본부·본사에 알리는 단계예요. 사진은 두 가지 방법(그 자리에서 촬영 / 미리 찍어두고 한번에)으로 올릴 수 있어요.",
      includeTwoWays: true,
      steps: branchSection1Steps,
      deleteInfo: {
        file: "11_delete_button.png",
        instruction: "잘못 찍었거나 올릴 필요 없는 사진은 삭제할 수 있어요.\n\n단, 제작물 전송을 마감한 뒤에는 삭제도 할 수 없어요(수정과 같은 규칙).",
      },
    },
    {
      sectionNo: 2,
      title: "조치결과 입력",
      description: "본사가 제작물마다 \"조치 지침\"을 정해서 보내주면, 조치가 필요한 항목에 한해 지침대로 처리한 뒤의 사진을 올려 \"조치완료\"로 바꾸는 단계예요. 다 끝났으면 \"조치결과 입력 마감\" 버튼을 눌러 알려주세요.",
      steps: branchSection2Steps,
    },
  ],
  lockCascade: {
    heading: "잠금 규칙 — 나는 언제 못 고치나요?",
    rules: [
      "지역본부가 마감하면 → 마감/수정 버튼이 모두 회색이 되고, 옆에 \"지역본부에 문의하세요\" 안내가 떠요.",
      "본사가 마감하면 → 지역본부도, 나도 전부 더 이상 고칠 수 없고, \"본사에 문의하세요\"로 안내가 바뀌어요.",
      "마감하기 전까지는 \"수정\" 버튼으로 언제든 다시 고칠 수 있어요.",
    ],
  },
  includeDirectiveTable: false,
  outFile: "BMS 전수조사 사용설명서 - 지점·대리점용.pptx",
});
console.log("저장 완료: 지점·대리점용");

// ---------- 지역본부용 ----------

const regionSection1Steps = [
  { stepNo: 1, file: "01_overview.png", title: "내 지역본부 현황 화면", instruction: "링크로 들어오면 소속 지점/대리점 전체 현황이 한 표에 보여요.", callout: null },
  { stepNo: 2, file: "02_filter_buttons.png", title: "전체/지점/대리점만 보기", instruction: "① \"전체\", \"지점\", \"대리점\" 버튼으로 원하는 것만 걸러볼 수 있고, 옆의 드롭다운으로 특정 지점/대리점 한 곳만 골라볼 수도 있어요.", callout: "필터 버튼을 눌러보세요." },
  { stepNo: 3, file: "19_status_panel_overview.png", title: "제작물 현황 패널 보기", instruction: "상단의 \"제작물 현황\" 패널에서 소속 지점/대리점 전체가 완료(초록)/미완료(주황) 배지로 한눈에 보여요. 괄호 안 숫자는 그 거점이 올린 제작물 개수예요.", callout: null },
  { stepNo: 4, file: "20_status_panel_badge_click.png", title: "거점 배지 누르기", instruction: "확인하고 싶은 거점의 배지를 누르면 그 거점 것만 걸러서 볼 수 있어요.", callout: "배지를 누르세요." },
  { stepNo: 5, file: "21_status_panel_filtered_table.png", title: "그 거점만 걸러진 표", instruction: "누른 거점의 제작물만 아래 표에 보여요. 전체로 다시 보려면 위쪽 \"전체\" 버튼을 누르면 돼요.", callout: null },
  { stepNo: 6, file: "04_note_inline_edit.png", title: "비고 직접 고치기", instruction: "표의 비고 칸을 눌러 바로 내용을 고칠 수 있어요. 지점 완료 여부와 관계없이 항상 가능해요(본사 마감 전까지).", callout: "비고 칸을 눌러 수정하세요." },
  { stepNo: 7, file: "05_photo_lightbox.png", title: "사진 크게 보기", instruction: "사진을 누르면 크게 확대돼서 잘 보여요.", callout: null },
  { stepNo: 8, file: "07_submission_lock_enabled.png", title: "전원 완료되면 마감 가능", instruction: "소속 지점/대리점이 전부 \"제작물 전송 마감\"을 하면, 이 버튼이 눌러질 수 있게 바뀌어요. (N/전체) 숫자로 몇 곳이 끝났는지 알 수 있어요.", callout: null },
  { stepNo: 9, file: "08_submission_region_closed.png", title: "지역본부 마감하기", instruction: "버튼을 눌러 마감하세요. 마감하면 버튼이 \"마감 해제\"로 바뀌는데, 같은 버튼을 다시 누르면 언제든 풀 수 있어요.", callout: "마감 버튼을 누르세요." },
  { stepNo: 10, file: "09_submission_hq_closed_badge.png", title: "본사가 마감하면", instruction: "본사가 마감하면 버튼이 사라지고 \"본사 제작물 전송 마감됨\" 글씨만 보여요. 이제 저도 더 못 고쳐요.", callout: null },
  { stepNo: 11, file: "10_note_disabled_after_hq_close.png", title: "비고 칸도 잠겨요", instruction: "본사가 마감한 뒤에는 비고 칸도 회색으로 바뀌면서 더 이상 고칠 수 없게 돼요.", callout: null },
];

const regionSection2Steps = [
  { stepNo: 1, file: "14_directive_visible.png", title: "본사가 보낸 조치 지침 확인하기", instruction: "본사가 \"조치 지침\"을 정해서 보내면, \"조치 지침\" 칸에 빨간색으로 바로 보여요. 나는 직접 지침을 정하지는 않지만, 소속 지점이 지침대로 잘 처리하는지 이 칸으로 계속 확인해야 해요.", callout: null },
  { stepNo: 2, file: "18_comment_visible.png", title: "본사가 남긴 코멘트 확인하기", instruction: "지침 아래에 본사가 직접 남긴 코멘트가 빨간색 굵은 글씨로 보일 때가 있어요. 소속 지점이 처리할 때 참고할 추가 설명이니 함께 확인하세요.", callout: null },
  { stepNo: 3, file: "15_action_pending_visible.png", title: "아직 조치 중인 항목 확인하기", instruction: "주황색 \"조치대기\" 뱃지는 그 지점이 아직 조치결과 사진을 올리지 않았다는 뜻이에요. \"조치 결과\" 칸이 비어있으면 아직 진행 중이라는 걸 알 수 있어요.", callout: null },
  { stepNo: 4, file: "16_action_done_visible.png", title: "조치가 끝난 항목 확인하기", instruction: "초록색 \"조치완료\" 뱃지로 바뀌고 \"조치 결과\" 칸에 사진이 올라오면, 그 지점이 조치를 끝낸 거예요. 이렇게 소속 지점들의 진행 상황을 하나씩 확인하세요.", callout: null },
  { stepNo: 5, file: "22_action_status_panel_overview.png", title: "조치결과 현황 패널 보기", instruction: "조치 지침이 배포되면 \"조치결과 현황\" 패널이 추가로 나타나요. 거점 배지의 괄호 안 숫자가 \"(제작물개수/조치결과완료개수)\" 두 개로 바뀌어요. 이 패널도 배지를 눌러 거점별로 걸러볼 수 있어요.", callout: null },
  { stepNo: 6, file: "12_action_lock_enabled.png", title: "조치결과도 같은 방식", instruction: "소속 지점 전원이 조치결과까지 다 올려 끝내면, 조치결과 입력도 똑같은 방식으로 마감할 수 있어요. 조치가 필요한 항목이 하나도 없는 지점도 \"조치완료\" 처리로 간주돼요.", callout: null },
  { stepNo: 7, file: "13_action_hq_closed_badge.png", title: "본사가 조치결과까지 마감하면", instruction: "\"본사 조치결과 마감됨\"이 보이면 이 라운드가 완전히 끝난 거예요.", callout: null },
];

await buildManual({
  manualTitle: "지역본부용",
  subtitle: "소속 지점/대리점 현황 확인부터 마감까지",
  diagramRole: "region",
  includeNotice: true,
  overviewBullets: [
    "나(지역본부)는 소속 지점/대리점이 올린 내용을 확인하고 마감하는 역할이에요.",
    "크게 1단계(제작물 입력 확인) → 2단계(조치결과 확인) 두 단계로 진행돼요.",
    "소속 지점/대리점 전원이 완료해야만 내가 마감할 수 있어요 — 한 곳이라도 안 하면 안 돼요.",
    "⚠ 화면이 자동으로 업데이트되지 않아요 — 지점이 새로 사진을 올려도 화면엔 바로 안 보여요. 화면 오른쪽 위 파란색 \"새로고침\" 버튼을 직접 눌러야 최신 내용이 보여요. 지점을 하나 골라 보는 중이어도 새로고침을 누르면 그 선택은 그대로 유지돼요.",
  ],
  sections: [
    {
      sectionNo: 1,
      title: "제작물 입력 확인",
      description: "소속 지점/대리점이 올린 제작물 사진과 비고를 확인하는 단계예요. 지점 전원이 \"제작물 전송 마감\"을 하면 지역본부도 마감 버튼을 눌러 본사에 전달할 수 있어요.",
      steps: regionSection1Steps,
      deleteInfo: {
        file: "17_delete_button.png",
        instruction: "지점이 올린 제작물을 지역본부가 대신 지울 수도 있어요.\n\n단, 본사가 마감한 뒤에는 삭제할 수 없어요.",
      },
    },
    {
      sectionNo: 2,
      title: "조치결과 확인",
      description: "본사가 보낸 처리 지침과, 소속 지점이 그 지침대로 조치결과 사진을 올렸는지를 확인하는 단계예요. 처리 지침을 직접 정하거나 조치결과 사진을 직접 올리지는 않지만, 소속 지점의 처리 현황을 끝까지 확인한 뒤 마감해야 해요.",
      steps: regionSection2Steps,
    },
  ],
  lockCascade: {
    heading: "잠금 규칙 — 나는 언제 못 고치나요?",
    rules: [
      "나는 소속 지점/대리점이 전부 끝나야 마감할 수 있어요.",
      "본사가 마감하면 → 나도, 소속 지점/대리점도 전부 더 이상 고칠 수 없어요.",
      "내가 마감한 뒤에도 본사가 마감하기 전까지는 \"마감 해제\"로 다시 풀 수 있어요.",
    ],
  },
  includeDirectiveTable: false,
  outFile: "BMS 전수조사 사용설명서 - 지역본부용.pptx",
});
console.log("저장 완료: 지역본부용");

// ---------- 본사용 ----------

const hqSection1Steps = [
  { stepNo: 1, file: "12_admin_entry.png", title: "관리 설정 화면", instruction: "본사용 링크로 들어오면 이 \"관리 설정\" 화면이 보여요. \"지역본부별 마감 현황\"에서 모든 지역본부의 진행 상황을 한눈에 볼 수 있어요.", callout: null },
  { stepNo: 2, file: "25_admin_round_tabs.png", title: "라운드 탭으로 과거 라운드도 바로 보기", instruction: "\"지역본부별 마감 현황\" 제목 아래 탭을 누르면 지난(종료된) 라운드도 지금과 똑같은 화면 구성으로 바로 조회할 수 있어요. 과거 라운드는 읽기전용이라 마감/종료 버튼이 사라지고 조회만 가능해요.", callout: "탭을 눌러 다른 라운드를 골라보세요." },
  { stepNo: 3, file: "21_admin_shortcut_links.png", title: "바로가기 버튼으로 이동하기", instruction: "지역본부 행에 있는 \"본사화면\"(①)·\"지역본부화면\"(②) 버튼을 누르면 해당 화면으로 바로 이동할 수 있어요. 아래 ③번처럼 지역본부 이름을 눌러도 같은 본사화면으로 들어가요.", callout: "바로가기 버튼을 눌러보세요." },
  { stepNo: 4, file: "13_admin_status_section.png", title: "지역본부 눌러서 들어가기", instruction: "확인하거나 작업할 지역본부 이름(파란 글씨)을 누르면 그 지역본부의 전체 현황 화면으로 들어가요.", callout: "지역본부 이름을 누르세요." },
  { stepNo: 5, file: "02_region_board_buttons.png", title: "지역본부 화면 살펴보기", instruction: "들어오면 위쪽에 3개 버튼이 있어요: ①제작물 전송 마감 ②조치 지침 배포 ③조치결과 마감. 오른쪽 위에는 전체/지점/대리점 필터와 특정 지점 하나만 골라보는 드롭다운도 있어요.", callout: "순서대로 눌러야 해요." },
  { stepNo: 6, file: "23_round_tabs.png", title: "본사용 화면에서도 과거 라운드를 탭으로", instruction: "지역본부 본사용 화면(이 화면) 제목 아래에도 똑같이 라운드 탭이 있어요. 지난 라운드를 눌러보면 그때 상태 그대로(읽기전용) 볼 수 있어요.", callout: "탭을 눌러 다른 라운드를 골라보세요." },
  { stepNo: 7, file: "03_directive_button_disabled_tooltip.png", title: "버튼 순서가 정해져 있어요", instruction: "\"조치 지침 배포\" 버튼은 \"제작물 전송 마감\"을 먼저 눌러야 활성화돼요. 아직 비활성(회색)이면 먼저 ①번부터 눌러주세요.", callout: null },
  { stepNo: 8, file: "18_status_panel_overview.png", title: "제작물 현황 패널 보기", instruction: "지역본부용과 똑같이 \"제작물 현황\" 패널에서 전체 지점/대리점의 완료(초록)/미완료(주황) 현황을 한눈에 보고, 거점 배지를 눌러 그 거점만 걸러볼 수 있어요.", callout: "거점 배지를 눌러보세요." },
  { stepNo: 9, file: "19_status_panel_filtered_table.png", title: "그 거점만 걸러진 표", instruction: "누른 거점의 제작물만 아래 표에 보여요. 전체로 다시 보려면 위쪽 \"전체\" 버튼을 누르면 돼요.", callout: null },
  { stepNo: 10, file: "04_submission_close_click.png", title: "① 제작물 전송 마감하기", instruction: "모든 제작물을 다 확인했으면 \"제작물 전송 마감\" 버튼을 누르세요.", callout: "제작물 전송 마감 버튼을 누르세요." },
  { stepNo: 11, file: "05_submission_closed_state.png", title: "마감된 모습", instruction: "버튼이 \"제작물 전송 마감 해제\"로 바뀌어요. 다시 누르면 언제든 풀 수 있어요.", callout: null },
];

const hqSection2Steps = [
  { stepNo: 1, file: "06_directive_enabled.png", title: "이제 지침 배포가 열렸어요", instruction: "제작물 전송을 마감하면 \"조치 지침 배포\" 버튼이 눌러질 수 있게 바뀌어요.", callout: null },
  { stepNo: 2, file: "07_directive_assign_buttons.png", title: "조치 지침 정해주기", instruction: "각 항목마다 ①~⑦ 지침 버튼 중 하나를 눌러 정해주세요. 빨간색은 조치가 필요한 지침, 초록색은 조치가 필요 없는 지침이에요.", callout: "지침 버튼 하나를 누르세요." },
  { stepNo: 3, file: "08_directive_selected_ring.png", title: "지침 선택 확인", instruction: "선택된 버튼에 테두리(ring)가 생겨서 어떤 지침을 골랐는지 한눈에 보여요.", callout: null },
  { stepNo: 4, file: "16_comment_input.png", title: "코멘트 남기기 ①", instruction: "항목마다 지침과 별도로 코멘트를 직접 입력할 수 있는 칸이 있어요. 지침만으로 설명이 부족할 때 추가로 안내할 내용을 적어주세요.", callout: "코멘트 칸을 누르세요." },
  { stepNo: 5, file: "17_comment_filled.png", title: "코멘트 남기기 ②", instruction: "입력한 코멘트는 빨간색 굵은 글씨로 지역본부·지점/대리점 화면에도 그대로 보여요. 지침과 함께 꼭 전달하고 싶은 내용이 있을 때 활용하세요.", callout: null },
  { stepNo: 6, file: "09_directive_draft_label.png", title: "아직 배포 전엔 \"초안\"", instruction: "배포하기 전까지는 \"(초안)\"이라고 표시돼요. 이 상태에서는 지역본부/지점 화면에는 전혀 보이지 않아요.", callout: null },
  { stepNo: 7, file: "10_directive_publish_click.png", title: "② 조치 지침 배포하기", instruction: "모든 항목에 지침(+코멘트)을 다 정했으면 \"조치 지침 배포\" 버튼을 누르세요. 그 순간 지역본부/지점 화면에도 바로 보이게 돼요.", callout: "조치 지침 배포 버튼을 누르세요." },
  { stepNo: 8, file: "20_action_status_panel_overview.png", title: "조치결과 현황 패널 보기", instruction: "조치 지침을 배포하면 \"조치결과 현황\" 패널이 추가로 나타나요. 거점 배지의 괄호 안 숫자가 \"(제작물개수/조치결과완료개수)\" 두 개로 바뀌어요.", callout: null },
  { stepNo: 9, file: "11_action_lock_button.png", title: "③ 조치결과 마감하기", instruction: "지점들이 조치결과 사진을 다 올렸으면 \"조치결과 마감\" 버튼을 눌러 이 라운드를 완전히 끝내세요.", callout: "조치결과 마감 버튼을 누르세요." },
  { stepNo: 10, file: "14_admin_links_section.png", title: "지점/지역본부에 링크 전달하기", instruction: "관리 설정 화면으로 돌아와 이 표에서 지역본부별 링크를 복사해 전달하거나, \"전체 링크 목록 다운로드\" 버튼으로 한번에 받을 수 있어요.", callout: "다운로드 버튼을 누르세요." },
  { stepNo: 11, file: "26_close_round_button.png", title: "전체 지역본부가 다 끝났으면 라운드 종료하기", instruction: "관리 설정의 \"지역본부별 마감 현황\" 섹션 상단에 \"라운드 종료\" 버튼이 상시 떠있어요. 평소엔 회색으로 비활성화돼 있다가, 전체 13개 지역본부가 제작물 전송·조치결과 입력 둘 다 지역본부·본사 단계까지 마감하면 이렇게 빨간색으로 바뀌면서 눌려요.\n\n누르면 이 라운드가 완전히 종료되고, 다음부터는 탭에서 과거 라운드로 조회만 할 수 있어요.", callout: "전체 지역본부가 끝나야 빨간색으로 바뀌어요." },
];

await buildManual({
  manualTitle: "본사용",
  subtitle: "조치 지침 배포부터 전체 마감까지",
  diagramRole: "hq",
  overviewBullets: [
    "나(본사)는 전체 과정의 마지막 열쇠를 쥐고 있어요 — 내가 마감하면 아무도 더 못 고쳐요.",
    "크게 1단계(제작물 전송 마감) → 2단계(조치 지침 배정·배포 및 조치결과 마감) 두 단계로 진행돼요.",
    "지역본부 확인 여부와 관계없이, 나는 언제나 전체 지역본부의 모든 내용을 볼 수 있어요.",
    "⚠ 화면이 자동으로 업데이트되지 않아요 — 지점/지역본부가 새로 내용을 올려도 화면엔 바로 안 보여요. 화면 오른쪽 위 파란색 \"새로고침\" 버튼을 직접 눌러야 최신 내용이 보여요. 지점을 하나 골라 보는 중이어도 새로고침을 누르면 그 선택은 그대로 유지돼요.",
  ],
  sections: [
    {
      sectionNo: 1,
      title: "제작물 전송 마감",
      description: "지역본부·지점/대리점이 올린 제작물을 전체적으로 확인한 뒤 \"제작물 전송 마감\" 버튼을 눌러 더 이상 등록/수정이 안 되도록 잠그는 단계예요. 이 작업이 끝나야 다음 단계인 조치 지침 배포가 열려요.",
      steps: hqSection1Steps,
    },
    {
      sectionNo: 2,
      title: "조치 지침 배정·배포 및 조치결과 마감",
      description: "제작물마다 어떻게 처리할지 \"조치 지침\"을 정해 배포하고, 필요하면 코멘트도 함께 남기는 단계예요. 지점들이 조치결과를 다 올리면 \"조치결과 마감\" 버튼으로 이 라운드를 완전히 끝내세요.",
      steps: hqSection2Steps,
      deleteInfo: {
        file: "15_delete_button.png",
        instruction: "본사는 마감 여부와 무관하게 언제든 제작물을 삭제할 수 있어요.\n\n단, 지난 라운드(과거 기록)는 삭제할 수 없어요.",
      },
    },
  ],
  lockCascade: {
    heading: "잠금 규칙 — 내가 마감하면 무슨 일이 생기나요?",
    rules: [
      "내가 제작물 전송을 마감하면 → 지역본부도, 지점/대리점도 더 이상 등록/수정할 수 없어요.",
      "내가 조치결과를 마감하면 → 지역본부도, 지점/대리점도 더 이상 조치결과를 올릴 수 없어요.",
      "가장 강력한 권한이에요 — 마감 전에 꼭 전체 내용을 다시 한번 확인해주세요.",
    ],
  },
  includeDirectiveTable: true,
  outFile: "BMS 전수조사 사용설명서 - 본사용.pptx",
});
console.log("저장 완료: 본사용");
