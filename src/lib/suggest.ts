export type Suggestion = { text: string; hint?: string; type?: 'cmd' | 'arg' | 'path' | 'hist' | 'tpl' };

const GENERIC = [
  'ls', 'ls -la', 'll', 'cd', 'pwd', 'cat', 'less', 'more', 'tail', 'head', 'grep', 'find', 'locate', 'which', 'whereis',
  'cp', 'mv', 'rm', 'mkdir', 'rmdir', 'touch', 'ln', 'chmod', 'chown', 'chgrp', 'stat', 'du', 'df', 'free', 'top', 'htop',
  'ps', 'ps aux', 'kill', 'killall', 'pkill', 'systemctl', 'service', 'journalctl', 'dmesg', 'apt', 'apt-get', 'yum', 'dnf',
  'tar', 'zip', 'unzip', 'rsync', 'scp', 'ssh', 'curl', 'wget', 'nano', 'vim', 'vi', 'sed', 'awk', 'sort', 'uniq', 'wc',
  'dig', 'nslookup', 'ping', 'traceroute', 'netstat', 'ss', 'iptables', 'ufw', 'crontab', 'date', 'uname', 'whoami', 'id',
  'sudo', 'su', 'env', 'export', 'history', 'screen', 'tmux', 'git', 'docker', 'composer', 'php', 'python3', 'pip3', 'node',
  'npm', 'mysql', 'psql', 'clickhouse-client', 'supervisorctl', 'nginx', 'apachectl', 'make', 'certbot', 'openssl', 'ln -s'
];

const SYSTEMCTL = ['status', 'start', 'stop', 'restart', 'reload', 'enable', 'disable', 'is-active', 'is-enabled', 'list-units', 'daemon-reload', 'cat', 'show', 'mask', 'unmask', 'list-timers'];

const GIT = ['status', 'pull', 'push', 'fetch', 'checkout', 'switch', 'branch', 'merge', 'rebase', 'log', 'diff', 'stash', 'commit -m', 'add .', 'reset --hard', 'remote -v', 'tag', 'clone', 'init'];

const ARTISAN = [
  'make:controller', 'make:model', 'make:migration', 'make:seeder', 'make:middleware', 'make:request', 'make:resource',
  'make:job', 'make:event', 'make:listener', 'make:mail', 'make:notification', 'make:policy', 'make:provider', 'make:test',
  'make:command', 'make:component', 'make:rule', 'make:observer', 'make:factory', 'make:cast',
  'migrate', 'migrate:fresh', 'migrate:rollback', 'migrate:status', 'migrate:refresh', 'migrate:reset',
  'db:seed', 'db:wipe', 'route:list', 'route:cache', 'route:clear', 'config:cache', 'config:clear',
  'cache:clear', 'view:cache', 'view:clear', 'storage:link', 'queue:work', 'queue:listen', 'queue:restart',
  'queue:failed', 'queue:retry all', 'schedule:run', 'schedule:list', 'schedule:work', 'optimize', 'optimize:clear',
  'tinker', 'serve', 'test', 'key:generate', 'vendor:publish', 'event:list', 'about', 'down', 'up', 'env'
];

const COMPOSER = ['install', 'require', 'update', 'remove', 'dump-autoload', 'dumpautoload', 'validate', 'show', 'outdated', 'why', 'audit', 'scripts', 'run-script', 'config', 'create-project', 'init', 'licenses', 'check-platform-reqs', 'clear-cache', 'diagnose', 'search', 'self-update', 'bump'];

const DOCKER = ['ps', 'ps -a', 'images', 'run', 'exec -it', 'logs -f', 'build', 'pull', 'push', 'stop', 'start', 'restart', 'rm', 'rmi', 'inspect', 'stats', 'top', 'cp', 'compose', 'system prune -af', 'volume ls', 'network ls', 'container ls', 'image ls'];
const DOCKER_COMPOSE = ['up -d', 'up', 'down', 'ps', 'logs -f', 'restart', 'build', 'pull', 'exec', 'run', 'config', 'stop', 'start'];

const MYSQL = ['-u root -p', '-u root -p -e "show databases;"', '-h localhost -u root -p', '--default-character-set=utf8mb4', '-e "select version();"', '--protocol=tcp'];
const PSQL = ['-U postgres', '-h localhost -U postgres', '-d postgres', '-c "\\l"', '-c "select version();"', '--list'];
const CH = ['--query', '-q', '--host=127.0.0.1', '--port=9000', '--user=default', '--password', '--database=default', '--multiquery', '--format=PrettyCompact', '--max_memory_usage=10000000000'];

const SUPERVISOR = ['status', 'start', 'stop', 'restart', 'tail -f', 'reread', 'update', 'reload', 'avail', 'add', 'remove', 'clear'];
const NGINX = ['-t', '-T', '-s reload', '-s stop', '-s quit', '-v'];
const APACHE = ['-t', 'configtest', 'graceful', 'restart', 'stop', 'start', 'status', 'fullstatus'];

const PHP = ['-v', '-m', '-i', '-l', '-r', '-S 127.0.0.1:8000', 'artisan', '-d display_errors=1', 'composer.phar'];
const PYTHON = ['-V', '-m venv .venv', '-m pip install -r requirements.txt', '-m pip freeze', 'manage.py runserver 0.0.0.0:8000', 'manage.py migrate', 'manage.py makemigrations', 'manage.py createsuperuser', '-c "print(1)"'];
const NPM = ['install', 'run dev', 'run build', 'ci', 'update', 'audit fix', 'start', 'test'];

type Ctx = { history: string[]; templates: { name: string; command: string }[]; dirs: string[]; cwd?: string };

function rank(list: Suggestion[], partial: string): Suggestion[] {
  const p = partial.toLowerCase();
  if (!p) return list;
  const starts = list.filter((s) => s.text.toLowerCase().startsWith(p));
  const contains = list.filter((s) => !s.text.toLowerCase().startsWith(p) && s.text.toLowerCase().includes(p));
  return [...starts, ...contains];
}

const mk = (list: string[], type: Suggestion['type'] = 'arg', hint?: string): Suggestion[] => list.map((text) => ({ text, type, hint }));

export function suggest(line: string, ctx: Ctx): Suggestion[] {
  const endsWithSpace = /\s$/.test(line);
  const raw = line.trim();
  const tokens = raw ? raw.split(/\s+/) : [];
  const partial = endsWithSpace ? '' : tokens[tokens.length - 1] || '';
  const prefixTokens = endsWithSpace ? tokens : tokens.slice(0, -1);

  // templates (always available at start of a line)
  const tpl: Suggestion[] = (ctx.templates || []).map((t) => ({ text: t.command, hint: 'шаблон: ' + t.name, type: 'tpl' }));

  if (!prefixTokens.length) {
    const hist: Suggestion[] = ctx.history.slice(0, 40).map((h) => ({ text: h, hint: 'история', type: 'hist' }));
    const cmds = mk(GENERIC, 'cmd');
    return dedupe(rank(dedupe([...tpl, ...hist, ...cmds]), partial)).slice(0, 14);
  }

  let baseIdx = 0;
  let base = prefixTokens[0].split('/').pop() || prefixTokens[0];
  if (base === 'sudo' && prefixTokens.length > 1) {
    base = prefixTokens[1].split('/').pop() || prefixTokens[1];
    baseIdx = 1;
  }
  const args = prefixTokens.slice(baseIdx + 1);
  const sub = args[0] || '';
  let list: Suggestion[] = [];

  const pathLike = /[\/~.]/.test(partial) || partial === '';
  if (base === 'php' || base === 'php8' || base === 'php8.3' || base === 'php8.2') {
    if (args[0] === 'artisan' || args[0] === 'art') list = mk(ARTISAN, 'arg', 'artisan');
    else list = mk(PHP, 'arg', 'php');
  } else if (base === 'artisan' || base === 'art') {
    list = mk(ARTISAN, 'arg', 'artisan');
  } else if (base === 'composer' || base === 'composer.phar') {
    list = mk(COMPOSER, 'arg', 'composer');
  } else if (base === 'docker' || base === 'docker.exe') {
    list = sub === 'compose' ? mk(DOCKER_COMPOSE, 'arg', 'compose') : mk(DOCKER, 'arg', 'docker');
    if (sub === 'compose' && args.length > 1) list = mk(DOCKER_COMPOSE, 'arg', 'compose');
  } else if (base === 'docker-compose') {
    list = mk(DOCKER_COMPOSE, 'arg', 'compose');
  } else if (base === 'systemctl' || base === 'service') {
    list = mk(SYSTEMCTL, 'arg', 'systemctl');
  } else if (base === 'git') {
    list = mk(GIT, 'arg', 'git');
  } else if (base === 'mysql' || base === 'mariadb' || base === 'mysqldump') {
    list = mk(MYSQL, 'arg', 'mysql');
  } else if (base === 'psql') {
    list = mk(PSQL, 'arg', 'psql');
  } else if (base === 'clickhouse-client' || base === 'clickhouse') {
    list = mk(CH, 'arg', 'clickhouse');
  } else if (base === 'supervisorctl') {
    list = mk(SUPERVISOR, 'arg', 'supervisor');
  } else if (base === 'nginx') {
    list = mk(NGINX, 'arg', 'nginx');
  } else if (base === 'apachectl' || base === 'apache2ctl' || base === 'httpd') {
    list = mk(APACHE, 'arg', 'apache');
  } else if (base === 'python' || base === 'python3' || base === 'py') {
    list = mk(PYTHON, 'arg', 'python');
  } else if (base === 'npm' || base === 'pnpm' || base === 'yarn') {
    list = mk(NPM, 'arg', 'node');
  } else if (base === 'pip' || base === 'pip3') {
    list = mk(['install', 'install -r requirements.txt', 'freeze', 'list', 'uninstall', 'install --upgrade pip'], 'arg', 'pip');
  } else if (base === 'cd' || base === 'ls' || base === 'll' || base === 'cat' || base === 'tail' || base === 'head' || base === 'vim' || base === 'nano' || base === 'less') {
    list = [];
  } else {
    list = mk(SYSTEMCTL, 'arg');
  }

  if (pathLike && ctx.dirs.length) {
    const slash = partial.lastIndexOf('/');
    const dirPart = slash >= 0 ? partial.slice(0, slash + 1) : '';
    const namePart = slash >= 0 ? partial.slice(slash + 1) : partial;
    const paths: Suggestion[] = ctx.dirs
      .filter((d) => d.toLowerCase().startsWith(namePart.toLowerCase()))
      .slice(0, 8)
      .map((d) => ({ text: dirPart + d, hint: 'папка', type: 'path' }));
    list = [...paths, ...list];
  }

  return dedupe(rank(dedupe(list), partial)).slice(0, 12);
}

function dedupe(list: Suggestion[]): Suggestion[] {
  const seen = new Set<string>();
  const out: Suggestion[] = [];
  for (const s of list) {
    const k = s.text.trim();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}

/** Replace the current (last) token with the accepted suggestion */
export function applySuggestion(line: string, text: string, endsWithSpace: boolean): string {
  if (endsWithSpace) return line + text;
  const idx = line.search(/\S+$/);
  if (idx === -1) return text;
  return line.slice(0, idx) + text;
}
