/** Turns a loaded pdf.js document into text, one line per visual row. */
export async function pdfToText(doc: any): Promise<string> {
  const pages: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const items = (content.items as any[])
      .filter(i => typeof i.str === 'string' && i.str.trim())
      .map(i => ({ x: i.transform[4] as number, y: i.transform[5] as number, s: i.str as string }))
      .sort((a, b) => b.y - a.y || a.x - b.x);
    const rows: { y: number; cells: { x: number; s: string }[] }[] = [];
    for (const it of items) {
      const row = rows[rows.length - 1];
      if (row && Math.abs(row.y - it.y) <= 2.5) row.cells.push(it);
      else rows.push({ y: it.y, cells: [it] });
    }
    pages.push(rows.map(r => r.cells.sort((a, b) => a.x - b.x).map(c => c.s).join(' ').replace(/\s+/g, ' ').trim()).join('\n'));
  }
  return pages.join('\n');
}
