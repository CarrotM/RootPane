import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { python } from '@codemirror/lang-python';
import { php } from '@codemirror/lang-php';
import { sql } from '@codemirror/lang-sql';
import { markdown } from '@codemirror/lang-markdown';
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { xml } from '@codemirror/lang-xml';
import { yaml } from '@codemirror/lang-yaml';
import { StreamLanguage } from '@codemirror/language';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import { properties } from '@codemirror/legacy-modes/mode/properties';
import { nginx } from '@codemirror/legacy-modes/mode/nginx';
import { dockerFile } from '@codemirror/legacy-modes/mode/dockerfile';
import { toml } from '@codemirror/legacy-modes/mode/toml';
import { powerShell } from '@codemirror/legacy-modes/mode/powershell';
import { c, cpp, java, csharp } from '@codemirror/legacy-modes/mode/clike';
import { go } from '@codemirror/legacy-modes/mode/go';
import { rust } from '@codemirror/legacy-modes/mode/rust';
import { ruby } from '@codemirror/legacy-modes/mode/ruby';
import { perl } from '@codemirror/legacy-modes/mode/perl';
import { lua } from '@codemirror/legacy-modes/mode/lua';
import { diff } from '@codemirror/legacy-modes/mode/diff';


// .env / dotenv: keys, "=", values and comments — bright and readable in F3
const dotenv = {
  startState: () => ({}),
  token(stream: any) {
    if (stream.sol() && stream.match(/^\s*#.*/)) return 'comment';
    if (stream.match(/^\s+/)) return null;
    if (stream.match(/^export/)) return 'keyword';
    if (stream.match(/^[A-Za-z_][A-Za-z0-9_.]*/)) return 'variableName';
    if (stream.match(/^=/)) return 'operator';
    if (stream.match(/^"[^"]*"/) || stream.match(/^'[^']*'/)) return 'string';
    if (stream.match(/^[^\s#]+/)) return 'string';
    stream.next();
    return null;
  }
};


// Apache/httpd: директивы в начале строки, секции <Directory ...>, комментарии и ${переменные}
const apacheConf = {
  startState: () => ({}),
  token(stream: any) {
    if (stream.sol()) {
      if (stream.match(/^\s*#.*/)) return 'comment';
      if (stream.match(/^\s*<\/?[A-Za-z][\w:-]*/)) return 'tagName';
      if (stream.match(/^\s*[A-Za-z][\w-]*/)) return 'keyword';
    }
    if (stream.match(/^\s+/)) return null;
    if (stream.match(/^"[^"]*"/) || stream.match(/^'[^']*'/)) return 'string';
    if (stream.match(/^\$\{[^}]+\}/)) return 'variableName';
    if (stream.match(/^\d+/)) return 'number';
    if (stream.match(/^(on|off|true|false|all|none|any)/i)) return 'bool';
    if (stream.match(/^#.*/)) return 'comment';
    stream.next();
    return null;
  }
};

const CODE_EXT = new Set([
  'js', 'jsx', 'mjs', 'cjs', 'ts', 'tsx', 'json', 'jsonc', 'py', 'pyw', 'php', 'phtml', 'blade',
  'sql', 'md', 'markdown', 'css', 'scss', 'less', 'html', 'htm', 'vue', 'twig', 'xml', 'svg',
  'yml', 'yaml', 'toml', 'ini', 'conf', 'cfg', 'env', 'properties', 'sh', 'bash', 'zsh', 'ps1',
  'psm1', 'bat', 'cmd', 'c', 'h', 'cpp', 'hpp', 'cc', 'cs', 'java', 'go', 'rs', 'rb', 'pl', 'lua',
  'diff', 'patch', 'log', 'txt', 'csv', 'tsv', 'htaccess', 'gitignore', 'nginx'
]);

const TEXT_NAMES = new Set(['.env', '.gitignore', '.htaccess', 'dockerfile', 'makefile', 'nginx.conf', 'httpd.conf', '.bashrc', '.zshrc', '.profile']);

export function isTextExt(name: string): boolean {
  const low = name.toLowerCase();
  if (TEXT_NAMES.has(low)) return true;
  if (low.startsWith('.')) return true;
  const ext = low.includes('.') ? low.split('.').pop() || '' : '';
  return CODE_EXT.has(ext);
}

export function extOf(name: string): string {
  const low = name.toLowerCase();
  if (low === 'dockerfile' || low === 'makefile') return low;
  return low.includes('.') ? low.split('.').pop() || '' : '';
}

export function langFor(name: string): any {
  const low = String(name || '').toLowerCase();
  const base = low.split(/[\\/]/).pop() || low;
  const ext = extOf(low);

  if (base === '.env' || base.startsWith('.env.')) return StreamLanguage.define(dotenv);
  if (base === 'dockerfile' || base.startsWith('dockerfile.')) return StreamLanguage.define(dockerFile);
  if (base === 'makefile') return StreamLanguage.define(shell);
  if (base === '.htaccess' || base === 'apache2.conf' || base === 'httpd.conf' || /apache|httpd/i.test(base)) return StreamLanguage.define(apacheConf);
  if (base.includes('nginx') && base.endsWith('.conf')) return StreamLanguage.define(nginx);
  if (base === '.gitignore' || base === '.dockerignore') return StreamLanguage.define(properties);

  switch (ext) {
    case 'js': case 'jsx': case 'mjs': case 'cjs': case 'ts': case 'tsx': return javascript({ typescript: ext.startsWith('ts'), jsx: true });
    case 'json': case 'jsonc': return json();
    case 'py': case 'pyw': return python();
    case 'php': case 'phtml': case 'blade': return php();
    case 'sql': return sql();
    case 'md': case 'markdown': return markdown();
    case 'css': case 'scss': case 'less': return css();
    case 'html': case 'htm': case 'vue': case 'twig': return html();
    case 'xml': case 'svg': case 'plist': return xml();
    case 'yml': case 'yaml': return yaml();
    case 'toml': return StreamLanguage.define(toml);
    case 'sh': case 'bash': case 'zsh': case 'profile': return StreamLanguage.define(shell);
    case 'ps1': case 'psm1': return StreamLanguage.define(powerShell);
    case 'bat': case 'cmd': return StreamLanguage.define(shell);
    case 'conf': return StreamLanguage.define(apacheConf);
    case 'ini': case 'cfg': case 'env': case 'properties': case 'htaccess': case 'gitignore': return StreamLanguage.define(properties);
    case 'nginx': return StreamLanguage.define(nginx);
    case 'c': case 'h': return StreamLanguage.define(c);
    case 'cpp': case 'hpp': case 'cc': case 'cxx': return StreamLanguage.define(cpp);
    case 'cs': return StreamLanguage.define(csharp);
    case 'java': return StreamLanguage.define(java);
    case 'go': return StreamLanguage.define(go);
    case 'rs': return StreamLanguage.define(rust);
    case 'rb': case 'rake': return StreamLanguage.define(ruby);
    case 'pl': case 'pm': return StreamLanguage.define(perl);
    case 'lua': return StreamLanguage.define(lua);
    case 'diff': case 'patch': return StreamLanguage.define(diff);
    default: return null;
  }
}

export function isMedia(name: string): 'image' | 'video' | 'audio' | 'pdf' | null {
  const e = extOf(name);
  if (['png', 'jpg', 'jpeg', 'jfif', 'gif', 'webp', 'bmp', 'svg', 'ico', 'avif', 'tif', 'tiff', 'heic', 'heif'].includes(e)) return 'image';
  if (['mp4', 'm4v', 'webm', 'mkv', 'mov', 'avi', 'mpg', 'mpeg', 'flv', 'wmv'].includes(e)) return 'video';
  if (['mp3', 'wav', 'flac', 'ogg', 'oga', 'm4a', 'aac', 'opus', 'wma'].includes(e)) return 'audio';
  if (e === 'pdf') return 'pdf';
  return null;
}

export function isCsv(name: string): boolean {
  const e = extOf(name);
  return e === 'csv' || e === 'tsv' || e === 'tab';
}


const MODEL_EXT = new Set(['stl', '3mf', 'step', 'stp']);
export function isModel(name: string): boolean {
  return MODEL_EXT.has(extOf(name));
}
