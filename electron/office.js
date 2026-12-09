'use strict';
const fsp = require('fs').promises;
const path = require('path');

/** Word / Excel preview. DOCX -> HTML (mammoth), XLSX/XLS/ODS -> sheets (SheetJS). */
async function preview(filePath) {
  const ext = path.extname(filePath).toLowerCase().replace('.', '');
  if (ext === 'docx' || ext === 'docm') {
    const mammoth = require('mammoth');
    const res = await mammoth.convertToHtml({ path: filePath }, {
      styleMap: [
        "p[style-name='Heading 1'] => h1:fresh",
        "p[style-name='Heading 2'] => h2:fresh",
        "p[style-name='Heading 3'] => h3:fresh"
      ]
    });
    return { kind: 'html', html: res.value || '', warnings: (res.messages || []).slice(0, 5).map((m) => m.message) };
  }
  if (ext === 'xlsx' || ext === 'xls' || ext === 'xlsm' || ext === 'ods') {
    const XLSX = require('xlsx');
    const wb = XLSX.readFile(filePath, { cellDates: true, sheetRows: 5000 });
    const sheets = wb.SheetNames.slice(0, 20).map((n) => {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '' });
      return { name: n, rows: rows.slice(0, 2000).map((r) => r.map((c) => (c == null ? '' : String(c)))) };
    });
    return { kind: 'sheets', sheets };
  }
  if (ext === 'csv' || ext === 'tsv') {
    const text = await fsp.readFile(filePath, 'utf8');
    return { kind: 'text', text };
  }
  if (ext === 'pptx') {
    // minimal text extraction: ppt/slides/slideN.xml <a:t> runs
    const JSZip = require('jszip');
    const zip = await JSZip.loadAsync(await fsp.readFile(filePath));
    const names = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const slides = [];
    for (const n of names.slice(0, 100)) {
      const xml = await zip.files[n].async('string');
      const texts = [...xml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((m) => m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
      slides.push(texts.join('\n'));
    }
    return { kind: 'slides', slides };
  }
  throw new Error('Формат ' + ext + ' не поддерживается для предпросмотра — откройте внешним приложением');
}

module.exports = { preview };
