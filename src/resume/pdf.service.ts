import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { type Browser, chromium } from 'playwright';
import { ApiError } from '../common/api-error.js';

const MARGIN = '15mm';

/** Prints HTML to PDF with one Chromium, launched on demand and reused. */
@Injectable()
export class PdfService implements OnModuleDestroy {
  private readonly logger = new Logger(PdfService.name);
  /** Set from the start of a launch, so concurrent requests share it. */
  private browser?: Promise<Browser>;

  async render(html: string): Promise<Buffer> {
    const browser = await this.getBrowser();
    // The HTML may hold personal data: no scripts and no network requests.
    const context = await browser.newContext({
      javaScriptEnabled: false,
      offline: true,
    });
    try {
      const page = await context.newPage();
      await page.setContent(html);
      return await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: { top: MARGIN, right: MARGIN, bottom: MARGIN, left: MARGIN },
      });
    } finally {
      await context.close();
    }
  }

  async onModuleDestroy(): Promise<void> {
    const launching = this.browser;
    this.browser = undefined;
    // A failed launch left nothing to close.
    await launching?.then(
      (browser) => browser.close(),
      () => {},
    );
  }

  private getBrowser(): Promise<Browser> {
    if (this.browser) return this.browser;

    const launching = this.launch();
    this.browser = launching;
    // A failed launch, or a browser that is gone, makes room for a new one.
    const forget = () => {
      if (this.browser === launching) this.browser = undefined;
    };
    launching.then((browser) => browser.on('disconnected', forget), forget);
    return launching;
  }

  private async launch(): Promise<Browser> {
    try {
      // Playwright's SIGTERM and SIGHUP handlers close the browser but leave the
      // process running. Without them, Node ends on the first signal.
      return await chromium.launch({
        handleSIGTERM: false,
        handleSIGHUP: false,
      });
    } catch (error) {
      if (!String(error).includes("Executable doesn't exist")) throw error;
      this.logger.error(error);
      throw new ApiError(
        500,
        'INTERNAL',
        'O Chromium que gera o PDF não está instalado. Rode `npx playwright install chromium` e tente de novo.',
      );
    }
  }
}
