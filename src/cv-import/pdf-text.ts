import { extractText, getDocumentProxy } from 'unpdf';
import { ApiError } from '../common/api-error.js';

// Below this, the file is a picture of a CV.
const MIN_VISIBLE_CHARACTERS = 200;

/** The text of a PDF, with its line breaks and one more between pages. */
export async function readPdfText(pdf: Uint8Array): Promise<string> {
  // NFC, or an accent apart from its letter would split a word or a domain.
  const text = (await readPages(pdf)).join('\n').normalize('NFC');
  if (text.replace(/\s/g, '').length < MIN_VISIBLE_CHARACTERS) {
    throw unreadable(
      'Este PDF só tem imagem, então não dá para ler o texto. Exporte o CV de novo pelo Google Docs ou Word.',
    );
  }
  return text;
}

async function readPages(pdf: Uint8Array): Promise<string[]> {
  try {
    // A copy, because pdf.js takes ownership of the bytes. Verbosity 0 leaves
    // only errors: its warnings are noise, and may quote the file.
    const document = await getDocumentProxy(new Uint8Array(pdf), {
      verbosity: 0,
    });
    try {
      return (await extractText(document, { mergePages: false })).text;
    } finally {
      await document.loadingTask.destroy();
    }
  } catch (error) {
    // pdf.js's own message is left out: it can carry bytes of the file.
    throw unreadable(
      (error as Error).name === 'PasswordException'
        ? 'Este PDF tem senha. Salve uma cópia sem senha.'
        : 'Este arquivo não é um PDF válido.',
    );
  }
}

function unreadable(message: string): ApiError {
  return new ApiError(422, 'PDF_UNREADABLE', message);
}
