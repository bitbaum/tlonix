// What can go with a question: pictures and text files (chatkit), and PDFs.
import type { AttachmentReader, StagedAttachment } from "@bitbaum/chatkit";
import { isPdfFile, PDF_MAX_BYTES, type readPdf, sheetName } from "@bitbaum/chatkit/pdf";

let reader: Promise<typeof readPdf> | null = null;
const load = () =>
  (reader ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "pdf.js";
    s.onload = () => resolve((window as unknown as { __readPdf: typeof readPdf }).__readPdf);
    s.onerror = () => ((reader = null), reject(new Error("the reader did not load")));
    document.head.append(s);
  }));

const MOST = 100_000; // letters of one file that go along (server/model/attachments.mjs)

export const readFile: AttachmentReader = async (file, ctx) => {
  if (!isPdfFile(file)) return undefined;
  if (file.size > PDF_MAX_BYTES) return { attachments: [], note: `${file.name} is too large: at most ${Math.round(PDF_MAX_BYTES / 1e6)} MB.` };
  ctx.progress(`Reading ${file.name}…`);
  const read = await load();
  const pdf = await read(file, { maxSheets: ctx.room, assetsUrl: "/pdfjs/" }).catch(() => null);
  if (!pdf) return { attachments: [], note: `${file.name} could not be opened. Is it locked with a password?` };
  if (pdf.kind === "text") {
    const cut = pdf.text.length > MOST;
    return {
      attachments: [{ kind: "text", name: file.name, content: pdf.text.slice(0, MOST) }],
      ...(cut ? { note: `${file.name} is long: Virgil gets about the first ${Math.floor((pdf.pageCount * MOST) / pdf.text.length)} of its ${pdf.pageCount} pages.` } : {}),
    };
  }
  return {
    attachments: pdf.sheets.map((s): StagedAttachment => ({ kind: "image", name: sheetName(file.name, s.firstPage, s.lastPage), mimeType: s.dataUrl.slice(5, s.dataUrl.indexOf(";")), dataBase64: s.dataUrl.slice(s.dataUrl.indexOf(",") + 1), previewUrl: s.dataUrl })),
    ...(pdf.pagesShown < pdf.pageCount ? { note: `${file.name}: the first ${pdf.pagesShown} of ${pdf.pageCount} pages, as pictures.` } : {}),
  };
};
