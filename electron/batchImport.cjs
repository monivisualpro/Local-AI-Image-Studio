'use strict';
/**
 * Turns a .txt / .csv / .docx / .pdf file into plain text (one paragraph or table row per line).
 * The renderer then splits that text into prompts. Dependency-free except PDF, which uses the optional
 * "pdfjs-dist" package when it is installed (PDF text layout is too irregular to parse by hand reliably).
 */
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const { extractZip } = require('./unzip.cjs');

const decodeEntities = (s) => s.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (_, e) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : ''; }
  return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()] || '';
});

/** word/document.xml -> text. Paragraphs become lines; a table row becomes "cell | cell | cell". */
function docxXmlToText(xml) {
  const para = (p) => {
    let t = '';
    const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\s*\/>/g;
    let m;
    while ((m = re.exec(p))) t += m[1] !== undefined ? decodeEntities(m[1]) : m[0].startsWith('<w:tab') ? '\t' : '\n';
    return t;
  };
  const tables = [];
  const body = xml.replace(/<w:tbl>[\s\S]*?<\/w:tbl>/g, (tbl) => {
    const rows = [];
    for (const tr of tbl.match(/<w:tr[\s>][\s\S]*?<\/w:tr>/g) || []) {
      const cells = (tr.match(/<w:tc>[\s\S]*?<\/w:tc>/g) || []).map((tc) => (tc.match(/<w:p[\s>][\s\S]*?<\/w:p>/g) || []).map(para).join(' ').trim());
      rows.push(cells.join(' | '));
    }
    tables.push(rows);
    return `<w:p>@@TABLE${tables.length - 1}@@</w:p>`;
  });
  const lines = [];
  for (const p of body.match(/<w:p[\s>][\s\S]*?<\/w:p>|<w:p\/>/g) || []) {
    const m = /@@TABLE(\d+)@@/.exec(p);
    if (m) lines.push(...tables[Number(m[1])]); else lines.push(para(p));
  }
  return lines.join('\n');
}

async function readDocx(file) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'docx-'));
  try {
    await extractZip(file, dir, {});
    const xml = await fsp.readFile(path.join(dir, 'word', 'document.xml'), 'utf8');
    return docxXmlToText(xml);
  } finally { await fsp.rm(dir, { recursive: true, force: true }); }
}

async function readPdf(file) {
  let pdfjs;
  try { pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'); }
  catch { const e = new Error('PDF import needs one optional package. Run "npm install pdfjs-dist" in the project folder, or copy the text from the PDF into a .txt file.'); e.code = 'pdf-missing'; throw e; }
  const data = new Uint8Array(await fsp.readFile(file));
  const task = pdfjs.getDocument({ data, useSystemFonts: false, disableFontFace: true, verbosity: 0 });
  const doc = await task.promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    pages.push(tc.items.map((it) => (it.str || '') + (it.hasEOL ? '\n' : '')).join(''));
  }
  try { await task.destroy(); } catch { /* already closed */ }
  return pages.join('\n');
}

async function readTextFile(file) {
  const buf = await fsp.readFile(file);
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString('utf16le');
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.subarray(3).toString('utf8');
  return buf.toString('utf8');
}

/** @returns {Promise<{name:string, ext:string, text:string}>} */
async function importPromptFile(file) {
  const ext = path.extname(file).slice(1).toLowerCase();
  const stat = await fsp.stat(file);
  if (stat.size > 50 * 1024 * 1024) throw new Error('That file is too large (over 50 MB).');
  let text;
  if (ext === 'docx') text = await readDocx(file);
  else if (ext === 'pdf') text = await readPdf(file);
  else if (['txt', 'csv', 'tsv', 'md', 'text'].includes(ext)) text = await readTextFile(file);
  else if (ext === 'doc') throw new Error('Old .doc files are not supported. Save the document as .docx (or .txt) and try again.');
  else throw new Error(`Unsupported file type ".${ext}". Use .txt, .csv, .docx or .pdf.`);
  return { name: path.basename(file), ext, text: text.replace(/\r\n?/g, '\n') };
}

module.exports = { importPromptFile, docxXmlToText };
