'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const manifests = { claude: '.claude/kit.json', codex: '.codex/workflow-kit.json' };
const sharedFiles = [
  'tasks/README.md', 'tasks/_template.md', 'tasks/_index.md',
  'docs/decisions.md', 'docs/specs/_template.md', 'docs/memory/project.md',
];

function installMode(project, target, opts) {
  const file = path.join(project, manifests[target]);
  const previous = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) : null;
  if (previous?.local_excludes !== undefined && (!Array.isArray(previous.local_excludes) ||
      previous.local_excludes.some(rule => typeof rule !== 'string' || !rule.startsWith('/') || /[\r\n\\]/.test(rule) || rule.split('/').includes('..')))) {
    throw new Error('Некорректный список локальных исключений в ' + manifests[target]);
  }
  if (opts.local && previous && !previous.local_excludes) {
    throw new Error('Для перехода на --local сначала удалите обычную установку ' + target + '.');
  }
  return { ...opts, local: opts.local || Boolean(previous?.local_excludes), previous };
}

function git(project, args) {
  return execFileSync('git', ['-C', project, ...args], { encoding: 'utf8', windowsHide: true }).trimEnd();
}

function excludePath(project) {
  const prefix = git(project, ['rev-parse', '--show-prefix']);
  if (prefix) throw new Error('--local требует корень рабочего дерева Git.');
  return path.resolve(project, git(project, ['rev-parse', '--git-path', 'info/exclude']));
}

// Preserve user rules and blocks owned by the other client.
function withBlock(text, target, patterns) {
  const start = '# workflow-kit local ' + target + ' start';
  const end = '# workflow-kit local ' + target + ' end';
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) || [];
  const starts = [];
  const ends = [];
  lines.forEach((line, index) => {
    if (line.trimEnd() === start) starts.push(index);
    if (line.trimEnd() === end) ends.push(index);
  });
  if (starts.length !== ends.length || starts.length > 1 || starts[0] > ends[0]) {
    throw new Error('Повреждены маркеры ' + target + ' в info/exclude.');
  }
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const block = patterns.length ? [start, ...patterns, end, ''].join(eol) : '';
  if (starts.length) {
    lines.splice(starts[0], ends[0] - starts[0] + 1, block);
    return lines.join('');
  }
  if (!block) return text;
  return text + (text && !text.endsWith('\n') ? eol : '') + block;
}

function readExclude(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return '';
    throw error;
  }
}

function prepare(project, target, opts, owned, settings) {
  const file = excludePath(project);
  const original = readExclude(file);
  const prior = opts.previous?.local_excludes || [];
  const rules = new Set(prior);

  if (['install', 'update'].includes(opts.command)) {
    const indexed = new Set(git(project, ['ls-files', '-z', '--', '.claude', '.codex', '.agents', 'tasks', 'docs']).split('\0'));
    for (const relative of owned) {
      if (indexed.has(relative) || (!prior.includes('/' + relative) && fs.existsSync(path.join(project, relative)))) {
        throw new Error('--local: конфликт с существующим файлом ' + relative);
      }
      rules.add('/' + relative);
    }

    if (indexed.has(settings)) throw new Error('--local: файл настроек уже отслеживается Git: ' + settings);
    if (!fs.existsSync(path.join(project, settings))) {
      rules.add('/' + settings);
    } else if (!rules.has('/' + settings)) {
      const ignored = spawnSync('git', ['-C', project, 'check-ignore', '-q', '--', settings], { windowsHide: true });
      if (ignored.status !== 0) throw new Error('--local: существующий файл настроек виден Git: ' + settings);
    }

    const other = installMode(project, target === 'claude' ? 'codex' : 'claude', {}).previous;
    for (const relative of sharedFiles) {
      if (!indexed.has(relative) && (!fs.existsSync(path.join(project, relative)) || other?.local_excludes?.includes('/' + relative))) {
        rules.add('/' + relative);
      }
    }
    for (const [dir, mask] of [['tasks', '/tasks/VC-[0-9]*.md'], ['docs/specs', '/docs/specs/VC-[0-9]*-*.md'], ['docs/memory', '/docs/memory/*.md']]) {
      if (!fs.existsSync(path.join(project, dir)) || other?.local_excludes?.includes(mask)) rules.add(mask);
    }
    // Repository .gitignore rules take precedence over info/exclude.
    const candidates = [...rules].filter(rule => !rule.includes('*')).map(rule => rule.slice(1));
    const checked = spawnSync('git', ['-C', project, 'check-ignore', '--no-index', '-v', '-z', '--stdin'], {
      input: candidates.join('\0') + '\0', encoding: 'utf8', windowsHide: true,
    });
    if (checked.status !== 0 && checked.status !== 1) throw new Error('git check-ignore: ' + (checked.stderr || checked.error));
    const records = checked.stdout.split('\0');
    for (let i = 0; i + 3 < records.length; i += 4) {
      if (records[i + 2].startsWith('!') && path.basename(records[i]) === '.gitignore') {
        throw new Error('--local: правило в ' + records[i] + ' делает файл видимым: ' + records[i + 3]);
      }
    }
  }

  const patterns = opts.command === 'uninstall' ? [] : [...rules].sort();
  const next = withBlock(original, target, patterns);
  return {
    patterns,
    current: next === original,
    apply() {
      if (opts.command === 'status' || next === original) return;
      process.stdout.write((opts.dryRun ? '[dry-run] ' : '') + 'Git: info/exclude (' + target + ')\n');
      if (opts.dryRun) return;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const lock = file + '.lock';
      const fd = fs.openSync(lock, 'wx');
      try {
        const latest = readExclude(file);
        fs.writeFileSync(fd, withBlock(latest, target, patterns));
      } catch (error) {
        fs.closeSync(fd);
        fs.unlinkSync(lock);
        throw error;
      }
      fs.closeSync(fd);
      try {
        fs.renameSync(lock, file);
      } catch (error) {
        fs.unlinkSync(lock);
        throw error;
      }
    },
  };
}

module.exports = { installMode, prepare };
