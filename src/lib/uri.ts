export function b64url(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64url(s: string): string {
  const b = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function arcRoot(archiveUri: string): string {
  return `arc://${b64url(archiveUri)}!/`;
}

export function parseUri(uri: string): { kind: 'local' | 'sftp' | 'arc'; path: string; sessionId?: string } {
  if (!uri) return { kind: 'local', path: '' };
  if (uri.startsWith('sftp://')) {
    const rest = uri.slice(7);
    const i = rest.indexOf('/');
    return { kind: 'sftp', sessionId: i === -1 ? rest : rest.slice(0, i), path: i === -1 ? '/' : rest.slice(i) };
  }
  if (uri.startsWith('arc://')) return { kind: 'arc', path: '/' };
  return { kind: 'local', path: uri };
}

/** Resolve a path typed by the user against a remote cwd. Supports ~, ~/x, .., ., absolute and relative */
export function resolveRemote(cwd: string, input: string, home?: string): string {
  let p = String(input || '').trim().replace(/^["']|["']$/g, '');
  const h = home || '/';
  if (!p) return cwd;
  if (p === '~') return h;
  if (p.startsWith('~/')) return joinPosix(h, p.slice(2));
  if (!p.startsWith('/')) return joinPosix(cwd, p);
  return normalizePosix(p);
}

export function joinPosix(base: string, rel: string): string {
  return normalizePosix((base.replace(/\/+$/, '') || '') + '/' + rel);
}

export function normalizePosix(p: string): string {
  const abs = p.startsWith('/');
  const out: string[] = [];
  for (const part of p.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { out.pop(); continue; }
    out.push(part);
  }
  return (abs ? '/' : '') + out.join('/');
}

export function basename(uri: string): string {
  if (uri.startsWith('sftp://')) {
    const p = parseUri(uri).path.replace(/\/+$/, '');
    return p.split('/').filter(Boolean).pop() || '/';
  }
  if (uri.startsWith('arc://')) {
    const m = uri.match(/!\/(.*)$/);
    const p = (m ? m[1] : '').replace(/\/+$/, '');
    return p.split('/').filter(Boolean).pop() || 'архив';
  }
  const parts = uri.replace(/[\\/]+$/, '').split(/[\\/]/);
  return parts[parts.length - 1] || uri;
}

/** Split a local/remote path into segments for the breadcrumb */
export function crumbs(uri: string): { label: string; uri: string }[] {
  if (uri.startsWith('sftp://')) {
    const { sessionId, path } = parseUri(uri);
    const parts = path.split('/').filter(Boolean);
    const out = [{ label: '~', uri: `sftp://${sessionId}/` }];
    let cur = '';
    for (const p of parts) { cur += '/' + p; out.push({ label: p, uri: `sftp://${sessionId}${cur}` }); }
    return out;
  }
  if (uri.startsWith('arc://')) {
    const m = uri.match(/^arc:\/\/([^!]+)!\/(.*)$/);
    if (!m) return [{ label: uri, uri }];
    const out = [{ label: 'архив', uri }];
    let cur = '';
    for (const p of m[2].split('/').filter(Boolean)) { cur += (cur ? '/' : '') + p; out.push({ label: p, uri: `arc://${m[1]}!/${cur}` }); }
    return out;
  }
  const m = uri.match(/^([a-zA-Z]:)[\\/](.*)$/);
  if (m) {
    const out = [{ label: m[1] + '\\', uri: m[1] + '\\' }];
    let cur = m[1] + '\\';
    for (const p of m[2].split(/[\\/]/).filter(Boolean)) { cur = cur.endsWith('\\') ? cur + p : cur + '\\' + p; out.push({ label: p, uri: cur }); }
    return out;
  }
  if (uri.startsWith('\\\\')) {
    const parts = uri.slice(2).split(/[\\/]/).filter(Boolean);
    const out: { label: string; uri: string }[] = [];
    let cur = '\\\\';
    for (const p of parts) { cur = cur.endsWith('\\') ? cur + p : cur + '\\' + p; out.push({ label: p, uri: cur }); }
    return out;
  }
  return [{ label: uri, uri }];
}

export function parentUri(uri: string): string | null {
  if (uri.startsWith('sftp://')) {
    const { sessionId, path } = parseUri(uri);
    const par = normalizePosix(path.replace(/\/+$/, '') + '/..') || '/';
    return `sftp://${sessionId}${par}`;
  }
  if (uri.startsWith('arc://')) {
    const m = uri.match(/^arc:\/\/([^!]+)!\/(.*)$/);
    if (!m) return null;
    const inner = m[2].replace(/\/+$/, '');
    if (!inner) {
      const arch = fromB64url(m[1]);
      const idx = arch.replace(/[\\/]+$/, '').lastIndexOf('\\');
      return idx > 2 ? arch.slice(0, idx) : arch;
    }
    const idx = inner.lastIndexOf('/');
    return `arc://${m[1]}!/${idx === -1 ? '' : inner.slice(0, idx)}`;
  }
  const norm = uri.replace(/[\\/]+$/, '');
  const idx = Math.max(norm.lastIndexOf('\\'), norm.lastIndexOf('/'));
  if (idx < 0) return null;
  if (/^[a-zA-Z]:$/.test(norm.slice(0, idx))) return norm.slice(0, idx + 1) + '\\';
  if (idx <= 1) return uri;
  return norm.slice(0, idx);
}
