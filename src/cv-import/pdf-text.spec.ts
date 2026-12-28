import { PdfService } from '../resume/pdf.service.js';
import { readPdfText } from './pdf-text.js';

const filler = 'Experiência fictícia com testes de software. '.repeat(10);

// Real Chromium builds the PDFs: the timeout covers a cold start.
describe('readPdfText', { timeout: 60_000 }, () => {
  const printer = new PdfService();
  const print = (body: string) =>
    printer.render(`<!DOCTYPE html><meta charset="utf-8">${body}`);

  afterAll(() => printer.onModuleDestroy());

  it('preserva as linhas, separa as páginas e não altera os bytes', async () => {
    const pdf = await print(`<p>Primeira linha</p><p>Segunda linha</p>
<p>${filler}</p><p style="break-before: page">Outra página</p>`);
    const copy = Buffer.from(pdf);

    const text = await readPdfText(pdf);

    expect(text).toMatch(/^Primeira linha *\nSegunda linha *\n/);
    expect(text).toMatch(/\nOutra página$/);
    expect(pdf).toEqual(copy);
  });

  it.each([
    ['vazio', Buffer.alloc(0)],
    ['que não é PDF', Buffer.from('Ana Exemplo, arquivo de texto')],
    ['cortado', Buffer.from('%PDF-1.7\n1 0 obj')],
  ])('arquivo %s → 422 sem o conteúdo dele', async (_, bytes) => {
    await expect(readPdfText(bytes)).rejects.toMatchObject({
      status: 422,
      code: 'PDF_UNREADABLE',
      message: 'Este arquivo não é um PDF válido.',
    });
  });

  it('PDF com senha → 422', async () => {
    await expect(readPdfText(lockedPdf())).rejects.toMatchObject({
      status: 422,
      code: 'PDF_UNREADABLE',
      message: 'Este PDF tem senha. Salve uma cópia sem senha.',
    });
  });

  it('menos de 200 caracteres visíveis → 422', async () => {
    const pdf = await print(`<p>${'a '.repeat(199)}</p>`);
    await expect(readPdfText(pdf)).rejects.toMatchObject({
      status: 422,
      code: 'PDF_UNREADABLE',
      message:
        'Este PDF só tem imagem, então não dá para ler o texto. Exporte o CV de novo pelo Google Docs ou Word.',
    });
    await expect(
      readPdfText(await print(`<p>${'a '.repeat(200)}</p>`)),
    ).resolves.toContain('a a');
  });
});

/** A one-page PDF whose empty password does not open it. */
function lockedPdf(): Buffer {
  const key = '0'.repeat(64);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>',
    `<< /Filter /Standard /V 1 /R 2 /P -4 /O <${key}> /U <${key}> >>`,
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, i) => {
    const offset = body.length;
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return String(offset).padStart(10, '0');
  });
  const xref = body.length;
  body += `xref\n0 5\n0000000000 65535 f \n${offsets.map((o) => `${o} 00000 n \n`).join('')}`;
  body += `trailer\n<< /Size 5 /Root 1 0 R /Encrypt 4 0 R /ID [<00> <00>] >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(body, 'latin1');
}
