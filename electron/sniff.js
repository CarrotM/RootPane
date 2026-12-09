'use strict';

/**
 * Content sniffing for files whose extension lies or tells nothing (.dat, .txt, no ext).
 * Returns a coarse kind plus a suggested extension for syntax highlighting.
 */

function looksBinary(buf) {
  const n = Math.min(buf.length, 4096);
  let bad = 0;
  for (let i = 0; i < n; i++) {
    const b = buf[i];
    if (b === 0) return true;
    if (b < 9 || (b > 13 && b < 32)) bad++;
  }
  return bad / Math.max(1, n) > 0.08;
}

function detectBuffer(buf) {
  const sample = buf.subarray(0, Math.min(buf.length, 16384));
  if (!sample.length) return { kind: 'empty', ext: '' };
  if (looksBinary(sample)) {
    // a few binary magic numbers worth naming
    const head = sample.subarray(0, 16);
    const hex = head.toString('hex');
    if (hex.startsWith('504b0304')) return { kind: 'binary', ext: 'zip', mime: 'application/zip' };
    if (hex.startsWith('25504446')) return { kind: 'binary', ext: 'pdf', mime: 'application/pdf' };
    if (hex.startsWith('89504e47')) return { kind: 'binary', ext: 'png', mime: 'image/png' };
    if (hex.startsWith('ffd8ff')) return { kind: 'binary', ext: 'jpg', mime: 'image/jpeg' };
    return { kind: 'binary', ext: '' };
  }

  let text = sample.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const t = text.replace(/^\s+/, '');
  const lower = t.toLowerCase();
  const firstLine = t.split(/\r?\n/)[0] || '';

  if (t.startsWith('<?php')) return { kind: 'code', ext: 'php' };
  if (t.startsWith('<?xml')) {
    if (/<svg[\s>]/i.test(t.slice(0, 400))) return { kind: 'code', ext: 'svg' };
    return { kind: 'code', ext: 'xml' };
  }
  if (lower.startsWith('<!doctype html') || lower.startsWith('<html')) return { kind: 'code', ext: 'html' };
  if (/^#!.*\b(bash|sh|zsh)\b/.test(firstLine)) return { kind: 'code', ext: 'sh' };
  if (/^#!.*\bpython/.test(firstLine)) return { kind: 'code', ext: 'py' };
  if (/^#!.*\bnode\b/.test(firstLine)) return { kind: 'code', ext: 'js' };
  if (/^\s*FROM\s+\S+/im.test(t.slice(0, 600))) return { kind: 'code', ext: 'dockerfile' };
  if (/^\s*(server|upstream|location|http)\s*\{/m.test(t.slice(0, 800))) return { kind: 'code', ext: 'nginx' };
  if (/^\s*(\{|\[)/.test(t)) {
    try {
      JSON.parse(text.length === sample.length ? text : text.slice(0, Math.max(1, text.lastIndexOf(',') + 1)) + '}');
      return { kind: 'json', ext: 'json' };
    } catch (_) {
      const trimmed = text.trim();
      if (/^\{\s*"/.test(trimmed) || /^\[\s*\{/.test(trimmed)) return { kind: 'json', ext: 'json' };
    }
  }
  if (/^(SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|WITH)\b/i.test(t) && /\b(FROM|INTO|TABLE|SET|VALUES|WHERE)\b/i.test(t.slice(0, 1200))) {
    return { kind: 'code', ext: 'sql' };
  }
  if (/^---\s*$/m.test(firstLine) || /^[\w.-]+:\s+\S/m.test(t.slice(0, 500)) && !/[;,]\s*\S+\s*$/m.test(firstLine)) {
    if (/^[\w.-]+:\s+\S/m.test(t.slice(0, 500))) return { kind: 'code', ext: 'yaml' };
  }
  if (/^\s*[[][\w .:-]+[]]\s*$/m.test(t.slice(0, 800)) || /^[A-Za-z_][\w.]*\s*=\s*\S/m.test(firstLine)) {
    return { kind: 'code', ext: 'ini' };
  }
  if (t.startsWith('# ') || /\n#{1,3}\s+\S/.test(t.slice(0, 800))) return { kind: 'code', ext: 'md' };

  // CSV / TSV: same column count on several lines
  const lines = t.split(/\r?\n/).filter((l) => l.trim()).slice(0, 12);
  if (lines.length >= 3) {
    for (const d of [',', ';', '\t', '|']) {
      const counts = lines.map((l) => l.split(d).length);
      if (counts[0] > 1 && counts.every((c) => c === counts[0])) {
        return { kind: 'csv', ext: d === '\t' ? 'tsv' : 'csv', delimiter: d };
      }
    }
  }
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(firstLine) || /^\[\d{4}-\d{2}-\d{2}/.test(firstLine)) return { kind: 'code', ext: 'log' };
  if (/^[\w.-]+:\s+\S/m.test(t.slice(0, 400)) && /[=:]/g.test(t.slice(0, 400))) return { kind: 'code', ext: 'yaml' };
  return { kind: 'text', ext: '' };
}

module.exports = { detectBuffer };
