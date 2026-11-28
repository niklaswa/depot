import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { pdfToText } from '../shared/pdftext';
import { parseTradeRepublic } from '../shared/trparser';
import type { ImportDoc } from '../shared/importer';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export interface PdfFile { file: File; path: string }
export interface ParseResult { docs: ImportDoc[]; ignored: number; unknown: string[]; failed: string[] }

/** Reads PDFs in the browser and extracts Trade Republic activities. Nothing but the result leaves the device. */
export async function parsePdfs(files: PdfFile[], onProgress: (done: number) => void): Promise<ParseResult> {
  const res: ParseResult = { docs: [], ignored: 0, unknown: [], failed: [] };
  let done = 0;
  for (const { file, path } of files) {
    try {
      const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), verbosity: 0 }).promise;
      const text = doc.numPages > 6 ? '' : await pdfToText(doc);
      await doc.destroy();
      const parsed = parseTradeRepublic(text);
      if (parsed.status === 'ok') res.docs.push({ dir: path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '', file: path, parsed });
      else if (parsed.status === 'unknown' && parsed.title) res.unknown.push(path);
      else res.ignored++;
    } catch {
      res.failed.push(path);
    }
    onProgress(++done);
  }
  return res;
}

/** Collects PDFs from a drop, walking into dropped folders. */
export async function filesFromDrop(items: DataTransferItemList): Promise<PdfFile[]> {
  const out: PdfFile[] = [];
  const walk = async (entry: any, prefix: string): Promise<void> => {
    if (entry.isFile) {
      if (!/\.pdf$/i.test(entry.name)) return;
      const file: File = await new Promise((ok, err) => entry.file(ok, err));
      out.push({ file, path: prefix + entry.name });
    } else if (entry.isDirectory) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) return;
      const reader = entry.createReader();
      for (;;) {
        const batch: any[] = await new Promise((ok, err) => reader.readEntries(ok, err));
        if (!batch.length) break;
        for (const e of batch) await walk(e, prefix + entry.name + '/');
      }
    }
  };
  const entries = [...items].map(i => i.webkitGetAsEntry?.()).filter(Boolean);
  for (const e of entries) await walk(e, '');
  return out;
}
