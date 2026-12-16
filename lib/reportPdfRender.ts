// HTML 문자열을 서버 환경(Render의 Linux 컨테이너)에서 PDF Buffer로 변환한다.
// 로컬 CLI(scripts/buildRoundPdf.mjs)는 시스템에 설치된 Edge를
// --print-to-pdf로 실행하지만, 배포 서버엔 Edge가 없으므로 여기서는
// puppeteer-core + @sparticuz/chromium(서버리스/컨테이너용 헤드리스
// Chromium 바이너리)으로 동일한 Chromium 인쇄 파이프라인을 재현한다
// (2026-12-16).
//
// 브라우저를 14개 PDF 생성 동안 하나로 재사용했더니 Render 무료 플랜
// (512MB RAM)에서 실제로 OOM으로 프로세스 전체가 재시작되는 것을 확인했다
// (2026-12-16, 2번째 지역본부에서 작업 상태가 조용히 "idle"로 리셋됨 — 캐치된
// JS 에러가 아니라 프로세스 자체가 죽었다 재시작된 증거). 그래서 PDF 1개당
// Chromium을 새로 띄우고 바로 닫아 메모리가 피크 수준에서 누적되지 않도록
// 한다(속도보다 메모리 안정성 우선).
import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";

// PDF는 WebGL이 전혀 필요 없으므로 그래픽 스택(및 swiftshader 번들)을 꺼서
// 메모리를 더 절감한다(2026-12-16, Render 무료플랜 OOM 대응).
chromium.setGraphicsMode = false;

export async function htmlToPdfBuffer(html: string): Promise<Buffer> {
  const browser = await puppeteer.launch({
    args: [
      ...chromium.args,
      // chromium.args엔 --disable-dev-shm-usage가 없어 컨테이너의 작은
      // /dev/shm 대신 호스트 RAM으로 공유메모리를 잡으려다 메모리 압박을
      // 더 키울 수 있다.
      "--disable-dev-shm-usage",
      // 브라우저/렌더러 프로세스를 분리하지 않고 하나로 합쳐 프로세스 간
      // 중복 코드/IPC 오버헤드를 줄인다 — PDF 1개당 새로 띄우고 바로 닫는
      // 1회성 작업이라 일부 안정성 트레이드오프를 감수할 만하다.
      "--single-process",
    ],
    executablePath: await chromium.executablePath(),
    headless: true,
  });
  try {
    const page = await browser.newPage();
    // page.setContent()는 networkidle0을 지원하지 않는다(page.goto 전용) —
    // "load"로 모든 <img> 리소스(Cloudinary 사진)가 로드될 때까지 기다린다.
    await page.setContent(html, { waitUntil: "load" });
    // 로컬 CLI(msedge --no-pdf-header-footer)와 동일하게 헤더/푸터 없이,
    // 기본 여백으로 인쇄한다.
    const pdf = await page.pdf({ printBackground: true, preferCSSPageSize: false, format: "A4", displayHeaderFooter: false });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}
