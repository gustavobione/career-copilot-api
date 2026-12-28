import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Logger } from '@nestjs/common';
import { type Browser, chromium } from 'playwright';
import type { MockInstance } from 'vitest';
import { ApiError } from '../src/common/api-error.js';
import { PdfService } from '../src/resume/pdf.service.js';

const HTML = '<!DOCTYPE html><p>Currículo fictício</p>';

const pageCount = (pdf: Buffer) =>
  pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length ?? 0;

// Real Chromium: the timeout covers a cold start.
describe('PdfService (e2e)', { timeout: 60_000 }, () => {
  let service: PdfService;
  let launch: MockInstance<typeof chromium.launch>;

  const launched = (index = 0) =>
    launch.mock.results[index].value as Promise<Browser>;

  beforeEach(() => {
    service = new PdfService();
    launch = vi.spyOn(chromium, 'launch');
  });

  afterEach(async () => {
    await service.onModuleDestroy();
    vi.restoreAllMocks();
  });

  it('pedidos simultâneos abrem um navegador só e não deixam contexto aberto', async () => {
    const pdfs = await Promise.all([
      service.render(HTML),
      service.render(HTML),
    ]);

    expect(launch).toHaveBeenCalledTimes(1);
    for (const pdf of pdfs) {
      expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    }
    expect((await launched()).contexts()).toHaveLength(0);
  });

  it('fecha o contexto quando a renderização falha', async () => {
    await service.render(HTML);
    const browser = await launched();
    const newContext = browser.newContext.bind(browser);
    vi.spyOn(browser, 'newContext').mockImplementationOnce(async (options) => {
      const context = await newContext(options);
      vi.spyOn(context, 'newPage').mockRejectedValue(new Error('falhou'));
      return context;
    });

    await expect(service.render(HTML)).rejects.toThrow('falhou');
    expect(browser.contexts()).toHaveLength(0);
  });

  it('abre outro navegador se o anterior foi fechado', async () => {
    await service.render(HTML);
    await (await launched()).close();

    const pdf = await service.render(HTML);

    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    expect(launch).toHaveBeenCalledTimes(2);
  });

  it('onModuleDestroy fecha o navegador', async () => {
    await service.render(HTML);

    await service.onModuleDestroy();

    expect((await launched()).isConnected()).toBe(false);
  });

  it('onModuleDestroy fecha um navegador que ainda está abrindo', async () => {
    // The render loses its browser, so it may fail.
    const rendering = service.render(HTML).catch(() => {});

    await service.onModuleDestroy();

    expect((await launched()).isConnected()).toBe(false);
    await rendering;
  });

  it('não executa JavaScript nem acessa a rede', async () => {
    let requests = 0;
    const server = createServer((_, response) => {
      requests += 1;
      response.end();
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;

    // The script would add a second page.
    const pdf = await service.render(`<!DOCTYPE html>
<img src="http://127.0.0.1:${port}/pixel.png">
<script>
  document.body.insertAdjacentHTML('beforeend', '<p style="break-before: page">2</p>');
</script>`);

    server.close();
    expect(requests).toBe(0);
    expect(pageCount(pdf)).toBe(1);
  });

  it('Chromium não instalado → 500 com o comando, registrando o erro', async () => {
    const original = new Error(
      "browserType.launch: Executable doesn't exist at chrome.exe",
    );
    launch.mockRejectedValueOnce(original);
    const log = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});

    const error = await service.render(HTML).catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).getStatus()).toBe(500);
    expect((error as ApiError).code).toBe('INTERNAL');
    expect((error as ApiError).message).toContain(
      'npx playwright install chromium',
    );
    expect(log).toHaveBeenCalledWith(original);
  });

  it('não memoriza uma falha ao abrir o navegador', async () => {
    launch.mockRejectedValueOnce(new Error('sem memória'));

    const first = await Promise.allSettled([
      service.render(HTML),
      service.render(HTML),
    ]);
    const pdf = await service.render(HTML);

    // Other failures pass through; the error filter turns them into a 500.
    for (const result of first) {
      expect(result).toMatchObject({
        status: 'rejected',
        reason: { message: 'sem memória' },
      });
    }
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    expect(launch).toHaveBeenCalledTimes(2);
  });
});
