// HTML 문자열을 서버 환경(Render의 Linux 컨테이너)에서 PDF Buffer로 변환한다.
// 로컬 CLI(scripts/buildRoundPdf.mjs)는 시스템에 설치된 Edge를
// --print-to-pdf로 실행하지만, 배포 서버엔 Edge가 없으므로 여기서는
// puppeteer-core + @sparticuz/chromium(서버리스/컨테이너용 헤드리스
// Chromium 바이너리)으로 동일한 Chromium 인쇄 파이프라인을 재현한다
// (2026-12-16).
import chromium from "@sparticuz/chromium";
import puppeteer, { type Browser } from "puppeteer-core";

let browserPromise: Promise<Browser> | null = null;

// 여러 PDF를 연달아 만들 때 브라우저 프로세스를 매번 새로 띄우지 않도록
// 요청(ZIP 생성) 1건 동안 재사용한다 — 호출자가 끝난 뒤 closeSharedBrowser()로
// 반드시 정리해야 한다(서버리스/컨테이너에서 프로세스가 좀비로 남지 않도록).
async function getSharedBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = puppeteer.launch({
      args: chromium.args,
      executablePath: await chromium.executablePath(),
      headless: true,
    });
  }
  return browserPromise;
}

export async function closeSharedBrowser() {
  if (!browserPromise) return;
  const browser = await browserPromise;
  await browser.close();
  browserPromise = null;
}

export async function htmlToPdfBuffer(html: string): Promise<Buffer> {
  const browser = await getSharedBrowser();
  const page = await browser.newPage();
  try {
    // page.setContent()는 networkidle0을 지원하지 않는다(page.goto 전용) —
    // "load"로 모든 <img> 리소스(Cloudinary 사진)가 로드될 때까지 기다린다.
    await page.setContent(html, { waitUntil: "load" });
    // 로컬 CLI(msedge --no-pdf-header-footer)와 동일하게 헤더/푸터 없이,
    // 기본 여백으로 인쇄한다.
    const pdf = await page.pdf({ printBackground: true, preferCSSPageSize: false, format: "A4", displayHeaderFooter: false });
    return Buffer.from(pdf);
  } finally {
    await page.close();
  }
}
