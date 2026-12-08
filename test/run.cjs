'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');

const KIT = path.resolve(__dirname, '..');
const INSTALL = path.join(KIT, 'install.js');
const BOARD = path.join(KIT, 'kit', 'hooks', 'board.js');
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'cwk-test-'));
const results = [];

function check(name, cond, detail) {
  results.push((cond ? 'PASS ' : 'FAIL ') + name + (detail === undefined ? '' : ' :: ' + String(detail).replace(/\s+$/, '')));
}

function safe(name, fn) {
  try {
    fn();
  } catch (e) {
    check(name + ' — исключение', false, String(e && e.stack).split('\n').slice(0, 2).join(' '));
  }
}

function mk(name) {
  const dir = path.join(ROOT, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function write(dir, rel, text) {
  const f = path.join(dir, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
}

function read(dir, rel) {
  try {
    return fs.readFileSync(path.join(dir, rel), 'utf8');
  } catch (e) {
    return null;
  }
}

function json(dir, rel) {
  const t = read(dir, rel);
  if (t === null) return null;
  try {
    return JSON.parse(t.charCodeAt(0) === 0xfeff ? t.slice(1) : t);
  } catch (e) {
    return null;
  }
}

// nvm4w иногда подсовывает node его собственный exe как скрипт: в stderr «node.exe:1 … SyntaxError». Это не результат теста — повторяем запуск.
const NODE_SHIM_GLITCH_RE = /node\.exe:1\r?\n[\s\S]*SyntaxError: Invalid or unexpected token/;

function spawnNode(args, cwd) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const r = cp.spawnSync(process.execPath, args, { encoding: 'utf8', cwd: cwd || KIT });
    if (!r.error && r.status !== null && !NODE_SHIM_GLITCH_RE.test(r.stderr || '')) {
      return { status: r.status, out: r.stdout || '', err: r.stderr || '' };
    }
    results.push('NOTE повтор spawn (' + (r.error ? r.error.message : r.status === null ? 'status null' : 'глюк шима node') + ')');
  }
  return { status: null, out: '', err: 'spawn не удался' };
}

function run(args) {
  return spawnNode([INSTALL].concat(args));
}

function git(dir, args) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const r = cp.spawnSync('git', ['-C', dir].concat(args), { encoding: 'utf8' });
    if (!r.error && r.status !== null) return { status: r.status, out: r.stdout || '', err: r.stderr || '' };
    results.push('NOTE повтор spawn git (' + (r.error ? r.error.message : 'status null') + ')');
  }
  return { status: null, out: '', err: 'spawn git не удался' };
}

function listAll(dir) {
  const out = [];
  const walk = (d, pre) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === '.git') continue;
      out.push(pre + e.name);
      if (e.isDirectory()) walk(path.join(d, e.name), pre + e.name + '/');
    }
  };
  walk(dir, '');
  return out.sort();
}

function lines(text) {
  return text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
}

function count(ls, value) {
  return ls.filter((l) => l.trim() === value).length;
}

const BLOCK = fs.readFileSync(path.join(KIT, 'kit', 'gitignore.block'), 'utf8').replace(/\n+$/, '');

// T1 — B1
safe('T1', function () {
  const d = mk('fix2-t1');
  write(d, '.gitignore', ['node_modules/', '.claude', 'dist/', '/.claude/', '.claude/*', '**/.claude/', '# claude-workflow-kit: заметка', ''].join('\n'));
  git(d, ['init', '-q']);
  const r1 = run(['install', d]);
  check('T1 install exit 0', r1.status === 0, 'exit ' + r1.status + ' ' + r1.err);
  const ls = lines(read(d, '.gitignore'));
  check('T1 одна секция кита', count(ls, '# claude-workflow-kit:start') === 1, ls.join(' | '));
  const idx = ls.indexOf('# claude-workflow-kit:start');
  check('T1 секция на месте первой .claude', idx === 1 && ls[0] === 'node_modules/', 'idx=' + idx);
  check(
    'T1 лишних .claude-строк нет',
    count(ls, '.claude') === 0 && count(ls, '/.claude/') === 0 && count(ls, '**/.claude/') === 0 && count(ls, '.claude/*') === 1,
    ls.join(' | ')
  );
  check('T1 dist/ и чужой комментарий целы', count(ls, 'dist/') === 1 && count(ls, '# claude-workflow-kit: заметка') === 1, ls.join(' | '));
  check('T1 ui-ux-pro-max SKILL.md установлен', fs.existsSync(path.join(d, '.claude', 'skills', 'ui-ux-pro-max', 'SKILL.md')));
  check('T1 ui-ux-pro-max search.py установлен', fs.existsSync(path.join(d, '.claude', 'skills', 'ui-ux-pro-max', 'scripts', 'search.py')));
  check('T1 ui-ux-pro-max styles.csv установлен', fs.existsSync(path.join(d, '.claude', 'skills', 'ui-ux-pro-max', 'data', 'styles.csv')));
  check('T1 ui-ux-pro-max LICENSE установлен', fs.existsSync(path.join(d, '.claude', 'skills', 'ui-ux-pro-max', 'LICENSE')));
  const ci1 = git(d, ['check-ignore', '-v', '.claude/agents/impl-opus.md']);
  check('T1 агент не игнорируется', ci1.status === 1 && ci1.out.trim() === '', 'exit ' + ci1.status + ' out=' + ci1.out.trim());
  const ci2 = git(d, ['check-ignore', '-v', '.claude/settings.local.json']);
  check('T1 settings.local.json игнорируется', ci2.status === 0, 'exit ' + ci2.status + ' ' + ci2.out.trim());
  const r2 = run(['install', d]);
  const total = (r2.out.match(/итого изменений: \d+ из \d+/) || [''])[0];
  check('T1 повторный install без изменений', /итого изменений: 0 /.test(r2.out), total);
  const s1 = run(['status', d]);
  check('T1 status exit 0', s1.status === 0, 'exit ' + s1.status + '\n' + s1.out);
  fs.appendFileSync(path.join(d, '.gitignore'), '.claude/\n');
  const s2 = run(['status', d]);
  check('T1 status видит дописанную .claude/', s2.status === 1 && /отличается\s+\.gitignore/.test(s2.out), 'exit ' + s2.status + ' ' + (s2.out.match(/.*\.gitignore.*/) || [''])[0]);
  const r3 = run(['update', d]);
  const s3 = run(['status', d]);
  check('T1 update чинит', r3.status === 0 && s3.status === 0 && count(lines(read(d, '.gitignore')), '.claude/') === 0, 'update ' + r3.status + ' status ' + s3.status);
});

// T2 — B2
safe('T2', function () {
  const d = mk('fix2-t2');
  write(d, '.claude/settings.json', '{"hooks":{"UserPromptSubmit":"oops"}}\n');
  const before = listAll(d);
  const r = run(['install', d]);
  const after = listAll(d);
  check('T2 install exit 1', r.status === 1, 'exit ' + r.status);
  check('T2 сообщение про hooks.UserPromptSubmit', /hooks\.UserPromptSubmit не массив/.test(r.err), r.err.trim());
  check('T2 ни одного нового файла', before.join(',') === after.join(','), after.join(','));
  check('T2 settings.json не тронут', read(d, '.claude/settings.json') === '{"hooks":{"UserPromptSubmit":"oops"}}\n');
});

// T3 — N1 BOM
safe('T3', function () {
  const d = mk('fix2-t3');
  const settings = { permissions: { allow: ['Bash'] }, hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo foreign' }] }] } };
  write(d, '.claude/settings.json', '\ufeff' + JSON.stringify(settings, null, 2) + '\n');
  const r = run(['install', d]);
  check('T3 install с BOM exit 0', r.status === 0, 'exit ' + r.status + ' ' + r.err);
  const buf = fs.readFileSync(path.join(d, '.claude', 'settings.json'));
  check('T3 файл записан без BOM', !(buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf), 'bytes ' + buf.slice(0, 3).join(','));
  const data = json(d, '.claude/settings.json');
  const foreign = data && data.hooks.PreToolUse[0].hooks[0].command === 'echo foreign';
  check('T3 чужой хук цел', foreign, JSON.stringify(data && data.hooks.PreToolUse));
  const kit = data && data.hooks.UserPromptSubmit;
  check('T3 хуки кита добавлены', !!kit && kit[0].hooks.length === 2, JSON.stringify(kit && kit[0].hooks.map((h) => h.args[0])));
});

// T4 — N2 + N3 node
safe('T4', function () {
  const d = mk('fix2-t4');
  const r1 = run(['install', d, '--node', './node']);
  check('T4 битый --node exit 1', r1.status === 1, 'exit ' + r1.status + ' ' + r1.err.trim());
  check('T4 ничего не записано', listAll(d).length === 0, listAll(d).join(','));
  const r2 = run(['install', d, '--node', process.execPath]);
  check('T4 install с валидным --node', r2.status === 0, 'exit ' + r2.status + ' ' + r2.err);
  const cmd1 = json(d, '.claude/settings.json').hooks.UserPromptSubmit[0].hooks[0].command;
  check('T4 command = указанный node', cmd1 === process.execPath, cmd1);
  check('T4 kit.json помнит node', json(d, '.claude/kit.json').node === process.execPath, JSON.stringify(json(d, '.claude/kit.json')));
  const r3 = run(['update', d]);
  const cmd2 = json(d, '.claude/settings.json').hooks.UserPromptSubmit[0].hooks[0].command;
  check('T4 update без флага не сбрасывает node', r3.status === 0 && cmd2 === process.execPath, 'exit ' + r3.status + ' command=' + cmd2);
  const s = run(['status', d]);
  check('T4 status exit 0', s.status === 0, 'exit ' + s.status + '\n' + s.out);
});

// T5 — N3 design_skill
safe('T5', function () {
  const d = mk('fix2-t5');
  const r1 = run(['install', d, '--no-design-skill']);
  check('T5 install --no-design-skill', r1.status === 0, 'exit ' + r1.status + ' ' + r1.err);
  check('T5 kit.json design_skill=false', json(d, '.claude/kit.json').design_skill === false, JSON.stringify(json(d, '.claude/kit.json')));
  const s = run(['status', d]);
  check('T5 status без флага exit 0', s.status === 0, 'exit ' + s.status + '\n' + s.out);
  check('T5 status не требует скилла', !/(отсутствует|нет в ките).*emil-design-eng/.test(s.out), (s.out.match(/.*emil-design-eng.*/g) || []).join(' / '));
  const r2 = run(['update', d]);
  check('T5 update без флага не ставит скилл', r2.status === 0 && !fs.existsSync(path.join(d, '.claude', 'skills', 'emil-design-eng')), 'exit ' + r2.status);
  const r3 = run(['update', d, '--design-skill']);
  check('T5 update --design-skill ставит скилл', r3.status === 0 && fs.existsSync(path.join(d, '.claude', 'skills', 'emil-design-eng', 'SKILL.md')), 'exit ' + r3.status);
  check('T5 kit.json design_skill=true', json(d, '.claude/kit.json').design_skill === true, JSON.stringify(json(d, '.claude/kit.json')));
});

// T6 — N4 чужой хук с похожим хвостом
safe('T6', function () {
  const d = mk('fix2-t6');
  const foreign = { type: 'command', command: 'node', args: ['C:/other/vendor/.claude/hooks/board.js'] };
  write(d, '.claude/settings.json', JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [foreign] }] } }, null, 2) + '\n');
  const r1 = run(['install', d]);
  const hasForeign = (data) =>
    JSON.stringify(data).indexOf('C:/other/vendor/.claude/hooks/board.js') >= 0;
  check('T6 install exit 0', r1.status === 0, 'exit ' + r1.status + ' ' + r1.err);
  check('T6 чужой хук на месте после install', hasForeign(json(d, '.claude/settings.json')), JSON.stringify(json(d, '.claude/settings.json')));
  const r2 = run(['uninstall', d]);
  check('T6 uninstall exit 0', r2.status === 0, 'exit ' + r2.status + ' ' + r2.err);
  check('T6 чужой хук на месте после uninstall', hasForeign(json(d, '.claude/settings.json')), JSON.stringify(json(d, '.claude/settings.json')));
});

// T7 — N5 board id
safe('T7', function () {
  const d = mk('fix2-t7');
  write(d, 'tasks/VC-001.md', '---\nid: VC-042\ntitle: Проверка ID\nstatus: in_progress\nsize: S\nupdated: 2026-09-16\n---\n\nтело\n');
  const r = spawnNode([BOARD, d, '--print']);
  const out = r.out;
  check('T7 задача под ID из имени файла', out.indexOf('[VC-001](VC-001.md)') >= 0, (out.match(/.*VC-001.*/g) || []).join(' / '));
  check('T7 секция «Не распознано»', out.indexOf('## Не распознано') >= 0 && /VC-001\.md.*id во frontmatter \(VC-042\) не совпадает с именем файла/.test(out), (out.match(/.*не совпадает.*/g) || []).join(' / '));
  check('T7 следующий ID от имени файла', out.indexOf('Следующий ID: VC-002') >= 0, (out.match(/Следующий ID.*/) || [''])[0]);
  check('T7 предупреждение в stderr', /не совпадает с именем файла/.test(r.err), r.err.trim());
});

// T8 — N6 косметика и удаление пустых файлов
safe('T8', function () {
  const a = mk('fix2-t8-empty');
  write(a, '.gitignore', '');
  const r1 = run(['install', a]);
  const gi = read(a, '.gitignore');
  check('T8a пустой .gitignore без ведущей пустой строки', r1.status === 0 && gi.indexOf('# claude-workflow-kit:start') === 0, JSON.stringify(gi.slice(0, 40)));

  const b = mk('fix2-t8-own');
  run(['install', b]);
  const r2 = run(['uninstall', b]);
  check('T8b uninstall exit 0', r2.status === 0, 'exit ' + r2.status + ' ' + r2.err);
  check('T8b CLAUDE.md кита удалён', !fs.existsSync(path.join(b, 'CLAUDE.md')), listAll(b).join(','));
  check('T8b settings.json кита удалён', !fs.existsSync(path.join(b, '.claude', 'settings.json')), listAll(b).join(','));

  const c = mk('fix2-t8-foreign');
  write(c, 'CLAUDE.md', '# Мой проект\n\nсвои правила\n');
  write(c, '.claude/settings.json', JSON.stringify({ permissions: { allow: ['Bash'] } }, null, 2) + '\n');
  run(['install', c]);
  const r3 = run(['uninstall', c]);
  const claude = read(c, 'CLAUDE.md');
  const st = json(c, '.claude/settings.json');
  check('T8c чужой CLAUDE.md остался', r3.status === 0 && claude !== null && claude.indexOf('# Мой проект') === 0 && claude.indexOf('claude-workflow-kit') < 0, JSON.stringify(claude));
  check('T8c чужой settings.json остался', st !== null && st.permissions.allow[0] === 'Bash' && st.hooks === undefined, JSON.stringify(st));

  const e = mk('fix2-t8-tail');
  write(e, '.gitignore', BLOCK + '\ntail.txt\n\n\n');
  const r4 = run(['uninstall', e]);
  check('T8d хвостовые пустые строки целы', r4.status === 0 && read(e, '.gitignore') === '.claude/\ntail.txt\n\n\n', JSON.stringify(read(e, '.gitignore')));
});

// T9 — регрессии
safe('T9', function () {
  const d = mk('fix2-t9');
  write(d, 'CLAUDE.md', '\ufeff# Проект\r\n\r\nсвои правила\r\n');
  write(d, '.gitignore', 'node_modules/\n.claude/\nsecrets.env\n');
  write(d, '.claude/settings.json', JSON.stringify({ permissions: { allow: ['Bash'] }, hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo foreign' }] }] } }, null, 2) + '\n');
  const r1 = run(['install', d]);
  check('T9 install exit 0', r1.status === 0, 'exit ' + r1.status + ' ' + r1.err);
  const claude = read(d, 'CLAUDE.md');
  check('T9 CLAUDE.md: BOM, CRLF, свой текст, секция', claude.charCodeAt(0) === 0xfeff && /\r\n/.test(claude) && !/[^\r]\n/.test(claude) && claude.indexOf('# Проект') === 1 && /claude-workflow-kit:start/.test(claude), JSON.stringify(claude.slice(0, 30)));
  const gi = lines(read(d, '.gitignore'));
  check('T9 .gitignore: блок на месте .claude/, хвост цел', gi[1] === '# claude-workflow-kit:start' && gi[gi.length - 1] === 'secrets.env', gi.join(' | '));
  const r2 = run(['update', d]);
  check('T9 update идемпотентен', r2.status === 0 && /итого изменений: 0 /.test(r2.out), (r2.out.match(/итого изменений.*/) || [''])[0]);
  const s = run(['status', d]);
  check('T9 status exit 0', s.status === 0, 'exit ' + s.status + '\n' + s.out);
  const r3 = run(['uninstall', d]);
  const claude2 = read(d, 'CLAUDE.md');
  const st = json(d, '.claude/settings.json');
  const gi2 = lines(read(d, '.gitignore'));
  check('T9 uninstall exit 0', r3.status === 0, 'exit ' + r3.status + ' ' + r3.err);
  check('T9 CLAUDE.md остался без секции', claude2 !== null && claude2.indexOf('# Проект') === 1 && claude2.indexOf('claude-workflow-kit') < 0, JSON.stringify(claude2));
  check('T9 settings.json: чужой хук цел, хуков кита нет', st.hooks.PreToolUse[0].hooks[0].command === 'echo foreign' && st.hooks.UserPromptSubmit === undefined && st.permissions.allow[0] === 'Bash', JSON.stringify(st));
  check('T9 .gitignore вернулся к .claude/', gi2.join('|') === 'node_modules/|.claude/|secrets.env', gi2.join('|'));
  check('T9 файлы кита удалены', !fs.existsSync(path.join(d, '.claude', 'agents')) && !fs.existsSync(path.join(d, '.claude', 'hooks')), listAll(d).join(','));
  check('T9 tasks/ и docs/ остались', fs.existsSync(path.join(d, 'tasks', 'README.md')) && fs.existsSync(path.join(d, 'docs', 'decisions.md')), listAll(d).join(','));
});

safe('T10', function () {
  const d = mk('fix2-t10');
  const legacy = { type: 'command', command: 'node "$CLAUDE_PROJECT_DIR/.claude/hooks/task-context.js"', timeout: 10 };
  write(d, '.claude/settings.json', JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [legacy] }] } }, null, 2) + '\n');
  const s1 = run(['status', d]);
  check('T10 status предупреждает про однострочный хук', /в старой однострочной форме/.test(s1.err), s1.err.trim());
  const r = run(['update', d]);
  const data = json(d, '.claude/settings.json');
  const flat = JSON.stringify(data);
  check('T10 update перевёл legacy в args-форму', r.status === 0 && flat.indexOf('$CLAUDE_PROJECT_DIR/.claude/hooks/task-context.js"') < 0 && flat.indexOf('${CLAUDE_PROJECT_DIR}/.claude/hooks/task-context.js') >= 0, flat);
  const s2 = run(['status', d]);
  check('T10 status после update exit 0', s2.status === 0 && !/однострочной/.test(s2.err), 'exit ' + s2.status + ' ' + s2.err.trim());
});

safe('T11', function () {
  const d = mk('fix2-t11');
  const r1 = run(['install', d, '--node', process.execPath]);
  check('T11 install с валидным --node', r1.status === 0, 'exit ' + r1.status + ' ' + r1.err);
  const kitJsonPath = path.join(d, '.claude', 'kit.json');
  const data = json(d, '.claude/kit.json');
  data.node = path.join(d, 'no-such-node.exe');
  fs.writeFileSync(kitJsonPath, JSON.stringify(data, null, 2) + '\n');
  const r2 = run(['update', d]);
  check('T11 update без --node с битым kit.json exit 0', r2.status === 0, 'exit ' + r2.status + ' ' + r2.err);
  check('T11 update предупреждает про node', /node не найден/.test(r2.err), r2.err.trim());
  const r3 = run(['update', d, '--node', path.join(d, 'no-such-node.exe')]);
  check('T11 update с явным битым --node exit 1', r3.status === 1, 'exit ' + r3.status + ' ' + r3.err.trim());
});

const SPEC = path.join(KIT, 'kit', 'hooks', 'spec.js');
const GUARD = path.join(KIT, 'kit', 'hooks', 'orchestrator-guard.js');

function spec(args) {
  return spawnNode([SPEC].concat(args));
}

const FILLED_SPEC = [
  '---',
  'id: VC-001',
  'title: Экспорт CSV',
  'status: draft',
  'approved:',
  'updated: 2026-09-18',
  '---',
  '# VC-001 — Экспорт CSV: спека',
  '',
  'Задача: tasks/VC-001.md.',
  '',
  '## Цель',
  'Админ выгружает список игроков в CSV одной кнопкой.',
  '',
  '## Трактовка и допущения',
  'Выгрузка синхронная, до 10 000 строк.',
  '',
  '## Не делаем',
  'Фильтры и выбор колонок — не в этой задаче.',
  '',
  '## Поведение',
  'Кнопка «Экспорт» в списке игроков; пустой список даёт файл с одной строкой заголовка; нет доступа — 403.',
  '',
  '## Контракты',
  '`GET /admin/players/export.csv` → `text/csv; charset=utf-8`, колонки `id,name,createdAt`.',
  '',
  '## Ограничения',
  'Node 18+, лимит 10 000 строк, тексты на русском.',
  '',
  '## Что меняется / что не меняется',
  '| Было | Станет |',
  '|---|---|',
  '| нет экспорта | кнопка и эндпоинт |',
  '',
  '## Зоны работ',
  '| Зона | Файлы | Потребляет | Производит | Исполнитель | Проверка |',
  '|---|---|---|---|---|---|',
  '| сервер | src/admin/export.ts | PlayerRepo.list() | GET /admin/players/export.csv | impl-opus | npm test |',
  '',
  '## Тесты',
  'test/admin/export.test.ts: пустой список → одна строка заголовка; 3 игрока → 4 строки.',
  '',
  '## Критерии приёмки',
  '- [ ] Админ нажимает «Экспорт» и получает CSV с колонками id,name,createdAt.',
  '',
  '## Открытые вопросы',
  '- Кодировка: решено: utf-8 с BOM.',
  '',
].join('\n');

// T12 — шаблон спеки: install создаёт, update дописывает недостающий, существующий не трогает
safe('T12', function () {
  const d = mk('spec-t12');
  const r1 = run(['install', d]);
  check('T12 install создал docs/specs/_template.md', r1.status === 0 && fs.existsSync(path.join(d, 'docs', 'specs', '_template.md')), 'exit ' + r1.status + ' ' + r1.err);
  check('T12 install скопировал spec.js', fs.existsSync(path.join(d, '.claude', 'hooks', 'spec.js')));
  check('T12 install скопировал скиллы spec и debug', fs.existsSync(path.join(d, '.claude', 'skills', 'spec', 'SKILL.md')) && fs.existsSync(path.join(d, '.claude', 'skills', 'debug', 'SKILL.md')));
  check('T12 шаблон задачи с полем spec', /^spec\s*:/m.test(read(d, 'tasks/_template.md')));

  const e = mk('spec-t12-upgrade');
  run(['install', e]);
  fs.rmSync(path.join(e, 'docs', 'specs'), { recursive: true, force: true });
  write(e, 'tasks/_template.md', '---\nid: VC-000\ntitle: Старый шаблон\nsize: M\nstatus: backlog\n---\n');
  write(e, 'docs/decisions.md', '# Мой журнал\n');
  const r2 = run(['update', e]);
  check('T12 update создал недостающий docs/specs/_template.md', r2.status === 0 && fs.existsSync(path.join(e, 'docs', 'specs', '_template.md')), 'exit ' + r2.status + ' ' + r2.err);
  check('T12 update не тронул существующие project-owned', read(e, 'docs/decisions.md') === '# Мой журнал\n' && read(e, 'tasks/_template.md').indexOf('Старый шаблон') >= 0);
  check('T12 update предупреждает про spec: в старом шаблоне', /нет поля spec/.test(r2.err), r2.err.trim());
  const r3 = run(['update', e]);
  check('T12 повторный update без изменений', r3.status === 0 && /итого изменений: 0 /.test(r3.out), (r3.out.match(/итого изменений.*/) || [''])[0]);
});

// T13 — spec.js: new / check / approve
safe('T13', function () {
  const d = mk('spec-t13');
  run(['install', d]);
  write(d, 'tasks/VC-001.md', '---\nid: VC-001\ntitle: Экспорт CSV\nsize: M\ntype: feature\nstatus: discuss\nspec:              # путь ставит spec.js new\ncreated: 2026-09-18\nupdated: 2026-09-18\n---\n# VC-001 — Экспорт CSV\n');
  const r0 = spec(['new', 'VC-001', 'Bad Slug', '--root', d]);
  check('T13 new с плохим slug exit 1', r0.status === 1 && /slug/.test(r0.err), 'exit ' + r0.status + ' ' + r0.err.trim());
  const r1 = spec(['new', 'VC-001', 'export-csv', '--root', d]);
  check('T13 new exit 0', r1.status === 0, 'exit ' + r1.status + ' ' + r1.err);
  const specText = read(d, 'docs/specs/VC-001-export-csv.md');
  check('T13 new создал спеку с id и title', specText !== null && /^id: VC-001$/m.test(specText) && /^title: Экспорт CSV$/m.test(specText) && /^# VC-001 — Экспорт CSV: спека$/m.test(specText), specText === null ? 'нет файла' : specText.slice(0, 120));
  check('T13 new прописал spec: в задаче', /^spec: docs\/specs\/VC-001-export-csv\.md$/m.test(read(d, 'tasks/VC-001.md')), (read(d, 'tasks/VC-001.md').match(/^spec.*$/m) || [''])[0]);
  const r2 = spec(['new', 'VC-001', 'export-csv', '--root', d]);
  check('T13 повторный new exit 1', r2.status === 1 && /уже есть/.test(r2.err), 'exit ' + r2.status + ' ' + r2.err.trim());
  const r3 = spec(['new', 'VC-099', '--root', d]);
  check('T13 new без задачи exit 1', r3.status === 1 && /нет файла tasks\/VC-099\.md/.test(r3.err), 'exit ' + r3.status + ' ' + r3.err.trim());

  const c1 = spec(['check', 'VC-001', '--root', d]);
  check('T13 check пустой спеки exit 1', c1.status === 1, 'exit ' + c1.status + '\n' + c1.out);
  check('T13 check видит пустые разделы и текст шаблона', /раздел «Цель» пуст/.test(c1.out) && /текст шаблона не заменён/.test(c1.out) && /нет ни одного пункта/.test(c1.out), c1.out);
  const a1 = spec(['approve', 'VC-001', '--root', d]);
  check('T13 approve пустой спеки exit 1, статус не менялся', a1.status === 1 && /^status: draft$/m.test(read(d, 'docs/specs/VC-001-export-csv.md')), 'exit ' + a1.status);

  write(d, 'docs/specs/VC-001-export-csv.md', FILLED_SPEC);
  const c2 = spec(['check', 'VC-001', '--root', d]);
  check('T13 check заполненной спеки exit 0', c2.status === 0 && /^ok docs\/specs\/VC-001-export-csv\.md \(status: draft\)/.test(c2.out), 'exit ' + c2.status + '\n' + c2.out);

  write(d, 'docs/specs/VC-001-export-csv.md', FILLED_SPEC.replace('- Кодировка: решено: utf-8 с BOM.', '- Кодировка: utf-8 или cp1251?'));
  const c3 = spec(['check', 'docs/specs/VC-001-export-csv.md', '--root', d]);
  check('T13 check по пути видит открытый вопрос', c3.status === 1 && /открытый вопрос без «решено»/.test(c3.out), c3.out);
  write(d, 'docs/specs/VC-001-export-csv.md', FILLED_SPEC.replace('Node 18+, лимит 10 000 строк', 'Node 18+, лимит TBD'));
  const c4 = spec(['check', 'VC-001', '--root', d]);
  check('T13 check видит заглушку TBD', c4.status === 1 && /заглушка/.test(c4.out), c4.out);

  write(d, 'docs/specs/VC-001-export-csv.md', FILLED_SPEC);
  const a2 = spec(['approve', 'VC-001', '--by', 'CEO', '--root', d]);
  const approved = read(d, 'docs/specs/VC-001-export-csv.md');
  check('T13 approve exit 0', a2.status === 0 && /утверждена/.test(a2.out), 'exit ' + a2.status + ' ' + a2.out + a2.err);
  check('T13 approve выставил status и approved', /^status: approved$/m.test(approved) && /^approved: \d{4}-\d{2}-\d{2} CEO$/m.test(approved), (approved.match(/^(status|approved):.*$/gm) || []).join(' | '));
  check('T13 approve не тронул тело спеки', approved.indexOf('## Критерии приёмки') >= 0 && approved.indexOf('Админ выгружает список игроков') >= 0);
  const c5 = spec(['check', 'VC-001', '--root', d]);
  check('T13 check после approve exit 0 со статусом approved', c5.status === 0 && /status: approved/.test(c5.out), c5.out);

  write(d, 'tasks/VC-002.md', '---\nid: VC-002\ntitle: Без спеки\nsize: M\nstatus: discuss\n---\n');
  const c6 = spec(['check', 'VC-002', '--root', d]);
  check('T13 check задачи без поля spec exit 1', c6.status === 1 && /нет поля spec/.test(c6.err), 'exit ' + c6.status + ' ' + c6.err.trim());
});

// T14 — проверка до вызова инструмента, без чтения транскрипта.
safe('T14', function () {
  const d = mk('spec-t14');
  run(['install', d]);
  write(d, 'tasks/VC-001.md', '---\nid: VC-001\nsize: M\nstatus: in_progress\nspec: docs/specs/VC-001-export-csv.md\n---\n');
  write(d, 'docs/specs/VC-001-export-csv.md', FILLED_SPEC);
  const guard = require(GUARD);
  const input = { hook_event_name: 'PreToolUse', cwd: d, tool_name: 'Agent', tool_input: { subagent_type: 'impl-opus', prompt: 'Workflow-Task: VC-001\ndocs/specs/VC-001-export-csv.md', run_in_background: true } };
  check('T14 draft denied before spawn', guard.handle(d, input).hookSpecificOutput?.permissionDecision === 'deny');
  write(d, 'docs/specs/VC-001-export-csv.md', FILLED_SPEC.replace('status: draft', 'status: approved').replace(/^approved:.*$/m, 'approved: 2026-10-15 test'));
  check('T14 approved foreground allowed', !guard.handle(d, { ...input, tool_input: { ...input.tool_input, run_in_background: false } }).hookSpecificOutput);
  check('T14 no transcript quota', !guard.handle(d, { hook_event_name: 'Stop', cwd: d }).decision);
});

// T15 — frontmatter: пустое значение с комментарием
safe('T15', function () {
  const board = require(BOARD);
  const parsed = board.parseFrontmatter('---\nid: VC-001\nspec:              # docs/specs/VC-001-x.md\nsize: M            # S | M | L\ntitle: "Bug #42"\n---\n');
  check('T15 spec: с комментарием — пустое значение', parsed.data && parsed.data.spec === '', JSON.stringify(parsed));
  check('T15 size с комментарием — значение без комментария', parsed.data && parsed.data.size === 'M', JSON.stringify(parsed));
  check('T15 title в кавычках с # цел', parsed.data && parsed.data.title === 'Bug #42', JSON.stringify(parsed));
});

safe('T16 Codex lifecycle', function () {
  const d = mk('codex lifecycle with spaces');
  const args = ['--target', 'codex', '--no-design-skill'];
  write(d, 'AGENTS.md', '\uFEFF# Правила проекта\r\nСохрани меня.\r\n');
  write(d, '.codex/config.toml', 'model = "project-model"\n');
  write(d, '.agents/skills/custom/SKILL.md', 'custom');
  const original = read(d, 'AGENTS.md');
  check('T16 dry-run exit 0', run(['install', d, ...args, '--dry-run']).status === 0);
  check('T16 dry-run ничего не пишет', read(d, 'AGENTS.md') === original && read(d, '.codex/workflow-kit.json') === null);
  const install = run(['install', d, ...args]);
  check('T16 install', install.status === 0, install.err);
  check('T16 только Codex', read(d, 'CLAUDE.md') === null && !fs.existsSync(path.join(d, '.claude')));
  check('T16 пользовательские инструкции сохранены', read(d, 'AGENTS.md').startsWith(original));
  check('T16 config сохранён', read(d, '.codex/config.toml') === 'model = "project-model"\n');
  check('T16 skill Codex без инструментов Claude', !/\.claude|run_in_background|SendMessage|claude-opus|claude-sonnet/.test(read(d, '.agents/skills/task/SKILL.md')));
  check('T16 путь поиска UI адаптирован', read(d, '.agents/skills/ui-ux-pro-max/SKILL.md').includes('.agents/skills/ui-ux-pro-max/scripts/search.py'));
  check('T16 Python cache не установлен', !listAll(d).some(f => f.includes('__pycache__')));
  check('T16 все навыки имеют frontmatter без BOM', listAll(d).filter(f => f.endsWith('/SKILL.md')).filter(f => !f.includes('/custom/')).every(f => /^---\r?\nname:/.test(read(d, f))));
  check('T16 status', run(['status', d, '--target=codex']).status === 0);
  const snapshot = listAll(d).filter(f => fs.statSync(path.join(d, f)).isFile()).map(f => [f, fs.readFileSync(path.join(d, f))]);
  check('T16 повторный install', run(['install', d, ...args]).status === 0);
  check('T16 повторная установка идемпотентна', snapshot.every(([f, content]) => fs.readFileSync(path.join(d, f)).equals(content)));
  write(d, '.agents/skills/task/SKILL.md', 'changed');
  check('T16 status видит изменение', run(['status', d, '--target', 'codex']).status === 1);
  write(d, 'tasks/VC-001.md', '---\nid: VC-001\ntitle: Экспорт CSV\nsize: M\nstatus: discuss\nspec:\n---\n');
  fs.mkdirSync(path.join(d, 'src'));
  const script = name => path.join(d, '.codex/workflow', name + '.js');
  check('T16 board из подкаталога', spawnNode([script('board')], path.join(d, 'src')).status === 0 && read(d, 'tasks/_index.md').includes('VC-001'));
  check('T16 board указывает Codex', read(d, 'tasks/_index.md').includes('.codex/workflow/board.js'));
  check('T16 spec new из подкаталога', spawnNode([script('spec'), 'new', 'VC-001', 'export-csv'], path.join(d, 'src')).status === 0);
  check('T16 spec отклоняет пустой шаблон', spawnNode([script('spec'), 'approve', 'VC-001']).status === 1);
  write(d, 'docs/specs/VC-001-export-csv.md', FILLED_SPEC);
  check('T16 spec check', spawnNode([script('spec'), 'check', 'VC-001']).status === 0);
  check('T16 spec approve', spawnNode([script('spec'), 'approve', 'VC-001', '--by', 'test']).status === 0);
  const specBefore = read(d, 'docs/specs/VC-001-export-csv.md');
  check('T16 update', run(['update', d, '--target', 'codex']).status === 0);
  check('T16 update восстановил skill', run(['status', d, '--target', 'codex']).status === 0);
  check('T16 update сохранил спеку', read(d, 'docs/specs/VC-001-export-csv.md') === specBefore);
  check('T16 uninstall dry-run', run(['uninstall', d, '--target', 'codex', '--dry-run']).status === 0 && read(d, '.agents/skills/task/SKILL.md') !== null);
  check('T16 uninstall', run(['uninstall', d, '--target', 'codex']).status === 0);
  check('T16 AGENTS восстановлен', read(d, 'AGENTS.md') === original);
  check('T16 пользовательские файлы и задачи сохранены', read(d, '.agents/skills/custom/SKILL.md') === 'custom' && read(d, '.codex/config.toml') !== null && read(d, 'docs/specs/VC-001-export-csv.md') === specBefore);
  check('T16 файлы кита удалены', read(d, '.agents/skills/task/SKILL.md') === null && read(d, '.codex/workflow-kit.json') === null);
  check('T16 повторный uninstall', run(['uninstall', d, '--target', 'codex']).status === 0);
});

safe('T17 coexistence', function () {
  const d = mk('both');
  check('T17 both install', run(['install', d, '--target', 'both', '--no-design-skill']).status === 0);
  check('T17 оба клиента установлены', read(d, 'CLAUDE.md') !== null && read(d, 'AGENTS.md') !== null);
  check('T17 both status', run(['status', d, '--target', 'both']).status === 0);
  check('T17 both update', run(['update', d, '--target', 'both']).status === 0);
  check('T17 удалить Claude', run(['uninstall', d]).status === 0);
  check('T17 Codex остаётся рабочим', run(['status', d, '--target', 'codex']).status === 0);
  check('T17 добавить Claude обратно', run(['install', d, '--no-design-skill']).status === 0);
  check('T17 удалить Codex', run(['uninstall', d, '--target', 'codex']).status === 0);
  check('T17 Claude остаётся рабочим', run(['status', d]).status === 0);
  check('T17 добавить Codex к Claude', run(['install', d, '--target', 'codex', '--no-design-skill']).status === 0);
  check('T17 удалить оба', run(['uninstall', d, '--target', 'both']).status === 0);
  check('T17 общие шаблоны сохранены', read(d, 'tasks/_template.md') !== null && read(d, 'docs/specs/_template.md') !== null);
  check('T17 созданный AGENTS удалён', read(d, 'AGENTS.md') === null);
});

safe('T18 validation', function () {
  const d = mk('codex-conflict');
  write(d, '.agents/skills/task/SKILL.md', 'user skill');
  check('T18 конфликт до записи обоих клиентов', run(['install', d, '--target', 'both']).status === 1 && read(d, 'CLAUDE.md') === null && read(d, 'AGENTS.md') === null);
  check('T18 чужой skill цел', read(d, '.agents/skills/task/SKILL.md') === 'user skill');
  const broken = mk('codex-broken');
  write(broken, 'AGENTS.md', '<!-- ai-workflow-kit:codex:start -->\n');
  check('T18 сломанные маркеры до записи', run(['install', broken, '--target', 'both']).status === 1 && read(broken, 'CLAUDE.md') === null);
  check('T18 неверный target', run(['install', broken, '--target', 'unknown']).status === 1);
  check('T18 пустой target', run(['install', broken, '--target']).status === 1);
  const invalid = mk('codex-manifest');
  write(invalid, '.codex/workflow-kit.json', JSON.stringify({ files: ['../outside'] }));
  check('T18 небезопасный manifest отклонён', run(['uninstall', invalid, '--target', 'codex']).status === 1);
});

safe('T19 Codex hooks lifecycle', function () {
  const d = mk('codex hooks with spaces');
  const foreign = { type: 'command', command: 'echo foreign', timeout: 3 };
  write(d, '.codex/hooks.json', '\uFEFF' + JSON.stringify({ description: 'user metadata', hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [foreign] }], SessionEnd: [{ hooks: [foreign] }] } }));
  check('T19 install hooks', run(['install', d, '--target', 'codex', '--no-design-skill']).status === 0);
  const initial = json(d, '.codex/hooks.json');
  check('T19 foreign hooks preserved', initial.description === 'user metadata' && initial.hooks.PreToolUse[0].hooks[0].command === foreign.command && initial.hooks.SessionEnd.length === 1);
  check('T19 four hook events', ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'Stop'].every(e => initial.hooks[e].length > 0));
  check('T19 update hooks', run(['update', d, '--target', 'codex']).status === 0);
  check('T19 hooks idempotent', JSON.stringify(json(d, '.codex/hooks.json')) === JSON.stringify(initial));
  const altered = json(d, '.codex/hooks.json');
  altered.hooks.Stop = [];
  write(d, '.codex/hooks.json', JSON.stringify(altered));
  check('T19 missing hook detected', run(['status', d, '--target', 'codex']).status === 1);
  check('T19 missing hook restored', run(['update', d, '--target', 'codex']).status === 0 && run(['status', d, '--target', 'codex']).status === 0);
  const hooksModule = require(path.join(KIT, 'lib', 'codex-hooks.js'));
  fs.mkdirSync(path.join(d, 'nested'));
  const invoked = cp.spawnSync(hooksModule.COMMAND, { shell: true, cwd: path.join(d, 'nested'), input: JSON.stringify({ hook_event_name: 'SessionStart', session_id: 'test', cwd: path.join(d, 'nested') }), encoding: 'utf8' });
  check('T19 portable command from nested cwd', invoked.status === 0 && JSON.parse(invoked.stdout).hookSpecificOutput.hookEventName === 'SessionStart', invoked.stderr);
  const config = json(d, '.codex/hooks.json');
  delete config.hooks.Stop[0].hooks[0].commandWindows; // Pre-1.6 installation.
  config.hooks.PreToolUse.at(-1).hooks[0].commandWindows = 'echo unrelated';
  write(d, '.codex/hooks.json', JSON.stringify(config));
  check('T19 platform command drift detected', run(['status', d, '--target', 'codex']).status === 1);
  const custom = run(['update', d, '--target', 'codex', '--node', process.execPath]);
  check('T19 migrate hook and remember node', custom.status === 0 && run(['status', d, '--target', 'codex']).status === 0);
  const handlers = json(d, '.codex/hooks.json').hooks.PreToolUse.flatMap(group => group.hooks);
  check('T19 exactly one migrated handler plus foreign hook', handlers.length === 2 && handlers[0].command === foreign.command);
  const handler = handlers[1];
  const executable = process.platform === 'win32' ? handler.commandWindows : handler.command;
  const fromNested = cp.spawnSync(executable, {
    shell: true, cwd: path.join(d, 'nested'), encoding: 'utf8',
    input: JSON.stringify({ hook_event_name: 'SessionStart', cwd: d }),
  });
  check('T19 custom node preserves JSON stdin/stdout', fromNested.status === 0 && JSON.parse(fromNested.stdout).hookSpecificOutput.hookEventName === 'SessionStart', fromNested.stderr);
  const invalid = mk('unavailable node');
  check('T19 unavailable node blocks both before writes', run(['install', invalid, '--target', 'both', '--node', path.join(invalid, 'absent')]).status === 1 && listAll(invalid).length === 0);
  check('T19 uninstall hooks', run(['uninstall', d, '--target', 'codex']).status === 0);
  const after = json(d, '.codex/hooks.json');
  check('T19 only foreign config remains', after.description === 'user metadata' && after.hooks.PreToolUse.length === 1 && after.hooks.SessionEnd.length === 1 && !after.hooks.Stop);
  const broken = mk('codex hooks invalid');
  write(broken, '.codex/hooks.json', '{"SessionStart":[]}');
  check('T19 malformed hooks fail before both install', run(['install', broken, '--target', 'both']).status === 1 && read(broken, 'CLAUDE.md') === null && read(broken, 'AGENTS.md') === null);
});

safe('T20 Codex gate', function () {
  const d = mk('codex-gate');
  run(['install', d, '--target', 'codex', '--no-design-skill']);
  const guard = require(path.join(d, '.codex/workflow/guard.js'));
  const base = { cwd: d, session_id: path.basename(d) + '-' + Date.now(), hook_event_name: 'PreToolUse' };
  const invoke = (tool, command) => guard.handle(d, { ...base, tool_name: tool, tool_input: { command } });
  const blocked = result => result.hookSpecificOutput && result.hookSpecificOutput.permissionDecision === 'deny';
  const patch = file => '*** Begin Patch\n*** Add File: ' + file + '\n+test\n*** End Patch';
  check('T20 no tasks no restriction', !blocked(invoke('apply_patch', patch('src/x.js'))));
  write(d, 'tasks/VC-001.md', '---\nid: VC-001\nsize: M\nstatus: discuss\nspec: docs/specs/VC-001-export-csv.md\n---\n');
  write(d, 'docs/specs/VC-001-export-csv.md', FILLED_SPEC);
  check('T20 draft denies patch', blocked(invoke('apply_patch', patch('src/x.js'))));
  check('T20 draft allows planning patch', !blocked(invoke('apply_patch', patch('docs/specs/VC-001-export-csv.md'))));
  check('T20 mixed patch denied', blocked(invoke('apply_patch', patch('tasks/VC-001.md') + '\n*** Add File: src/x.js\n+x')));
  check('T20 renamed destination denied', blocked(invoke('apply_patch', '*** Update File: tasks/VC-001.md\n*** Move to: src/x.js\n@@\n-x\n+y')));
  check('T20 traversal denied', blocked(invoke('apply_patch', patch('tasks/../../outside.md'))));
  check('T20 shell write denied', blocked(invoke('Bash', 'Set-Content src/x.js test')));
  check('T20 shell interpreter denied', blocked(invoke('Bash', 'node -e "require(\'fs\').writeFileSync(\'x.js\',\'x\')"')));
  check('T20 chained commands denied', blocked(invoke('Bash', 'Get-Content tasks/VC-001.md; Set-Content x.js test')));
  check('T20 plain read allowed', !blocked(invoke('Bash', 'Get-Content tasks/VC-001.md')));
  check('T20 spec helper allowed', !blocked(invoke('Bash', 'node .codex/workflow/spec.js check VC-001')));
  check('T20 spawn denied', blocked(invoke('spawn_agent', 'implement VC-001')));
  for (const role of ['explore-opus', 'product-critic', 'arch-critic', 'ui-designer', 'impl-sonnet', 'impl-opus', 'review-opus']) {
    const result = guard.handle(d, { ...base, tool_name: 'spawn_agent', tool_input: { agent_type: role } });
    check('T20 draft role ' + role, Boolean(blocked(result)) === (role.startsWith('impl-') || role === 'review-opus'));
  }
  write(d, 'docs/specs/VC-001-export-csv.md', FILLED_SPEC.replace('status: draft', 'status: approved').replace(/^approved:.*$/m, 'approved: 2026-09-28 tester'));
  check('T20 approved patch allowed', !blocked(invoke('apply_patch', patch('src/x.js'))));
  write(d, 'docs/specs/VC-001-export-csv.md', read(d, 'docs/specs/VC-001-export-csv.md').replace('Node 18+, лимит 10 000 строк', 'TODO'));
  check('T20 invalid approved spec denied', blocked(invoke('apply_patch', patch('src/x.js'))));
  write(d, 'tasks/VC-001.md', '---\nid: VC-001\nsize: S\nstatus: done\n---\n## Критерии приёмки\n- [ ] результат\n');
  check('T20 Stop detects missing acceptance', guard.handle(d, { ...base, hook_event_name: 'Stop' }).decision === 'block');
  check('T20 Stop no infinite loop', !guard.handle(d, { ...base, hook_event_name: 'Stop', stop_hook_active: true }).decision);
  write(d, 'tasks/VC-001.md', '---\nid: VC-001\nsize: S\nstatus: done\n---\n## Критерии приёмки\n- [x] результат\n## Приёмка (свидетельства)\nnode --test: код 0, 3 PASS\n');
  check('T20 complete acceptance allowed', !guard.handle(d, { ...base, hook_event_name: 'Stop' }).decision);
  const done = read(d, 'tasks/VC-001.md');
  for (const [result, blocked] of [['./gradlew test → exit 0, 12 tests', false], ['npm test: exit 12, 3 PASS', true], ['exit 0', true]]) {
    write(d, 'tasks/VC-001.md', done.replace('node --test: код 0, 3 PASS', result));
    check('T20 verification evidence ' + result, (guard.handle(d, { ...base, hook_event_name: 'Stop' }).decision === 'block') === blocked);
  }
  write(d, 'tasks/VC-002.md', '---\nid: VC-002\nsize: M\nstatus: discuss\nspec:\n---\n');
  guard.handle(d, { ...base, hook_event_name: 'UserPromptSubmit', prompt: '$task VC-002' });
  check('T20 explicit task selects pending gate', blocked(invoke('apply_patch', patch('src/x.js'))));
  guard.handle(d, { ...base, hook_event_name: 'UserPromptSubmit', prompt: '$task VC-001' });
  check('T20 unrelated draft does not block selected S task', !blocked(invoke('apply_patch', patch('src/x.js'))));
});

safe('T21 Codex agent profiles', function () {
  const d = mk('codex-roles');
  check('T21 install', run(['install', d, '--target', 'codex', '--no-design-skill']).status === 0);
  const roles = fs.readdirSync(path.join(KIT, 'kit/agents')).map(f => f.replace('.md', ''));
  const effortByRole = {
    'explore-opus': 'medium',
    'impl-sonnet': 'medium',
    'product-critic': 'medium',
    'ui-designer': 'medium',
    'arch-critic': 'high',
    'impl-opus': 'high',
    'review-opus': 'xhigh',
  };
  for (const role of roles) {
    const description = /^description: (.+)$/m.exec(fs.readFileSync(path.join(KIT, 'kit/agents', role + '.md'), 'utf8'));
    check('T21 Claude description is YAML-safe ' + role, !!description && typeof JSON.parse(description[1]) === 'string');
    const text = read(d, '.codex/agents/' + role + '.toml');
    check('T21 model and effort ' + role,
      text.includes('model = "gpt-6.2-sol"') &&
      text.includes('model_reasoning_effort = "' + effortByRole[role] + '"') &&
      text.includes('name = "' + role + '"') && text.includes('developer_instructions = '));
  }
  write(d, '.codex/agents/custom.toml', 'user profile');
  write(d, '.codex/agents/explore-opus.toml', 'drift');
  check('T21 detects profile drift', run(['status', d, '--target', 'codex']).status === 1);
  check('T21 repairs profile drift', run(['update', d, '--target', 'codex']).status === 0 && run(['status', d, '--target', 'codex']).status === 0);
  check('T21 uninstall', run(['uninstall', d, '--target', 'codex']).status === 0);
  check('T21 owned removed custom preserved', roles.every(role => read(d, '.codex/agents/' + role + '.toml') === null) && read(d, '.codex/agents/custom.toml') === 'user profile');
  const conflict = mk('codex-role-conflict');
  write(conflict, '.codex/agents/impl-opus.toml', 'user profile');
  check('T21 conflict before either target changes', run(['install', conflict, '--target', 'both']).status === 1 && read(conflict, 'CLAUDE.md') === null && read(conflict, '.codex/agents/impl-opus.toml') === 'user profile');
});

safe('T22 shared policy hook processes', function () {
  const d = mk('shared policy spaces');
  run(['install', d, '--target', 'both', '--no-design-skill']);
  const approved = FILLED_SPEC.replace('status: draft', 'status: approved').replace(/^approved:.*$/m, 'approved: 2026-10-15 fixture');
  const task = (id, size, status, ref) => write(d, 'tasks/' + id + '.md', '---\nid: ' + id + '\nsize: ' + size + '\nstatus: ' + status + '\nspec: ' + ref + '\n---\n');
  task('VC-001', 'M', 'discuss', 'docs/specs/VC-001-export-csv.md');
  task('VC-002', 'S', 'in_progress', '');
  write(d, 'docs/specs/VC-001-export-csv.md', FILLED_SPEC);
  check('T22 identical policy in both clients', read(d, '.codex/workflow/workflow-policy.js') === read(d, '.claude/hooks/workflow-policy.js'));
  const cases = [
    ['Write code', 'Write', { file_path: 'src/a.js', content: 'x' }, true],
    ['Write plan', 'Write', { file_path: path.join(d, 'docs/specs/VC-001-export-csv.md'), content: 'x' }, false],
    ['Edit memory', 'Edit', { file_path: 'docs/memory/project.md' }, false],
    ['MultiEdit code', 'MultiEdit', { file_path: 'src/a.js' }, true],
    ['notebook', 'NotebookEdit', { notebook_path: 'a.ipynb' }, true],
    ['PowerShell write', 'PowerShell', { command: 'Set-Content src/a.js x' }, true],
    ['exec cmd write', 'exec_command', { cmd: 'Set-Content src/a.js x' }, true],
    ['exec cmd read', 'exec_command', { cmd: 'Get-Content README.md' }, false],
    ['stdin write', 'write_stdin', { chars: 'Set-Content src/a.js x\n' }, true],
    ['stdin poll', 'write_stdin', { chars: '' }, false],
    ['Claude critic', 'Agent', { subagent_type: 'arch-critic', prompt: 'Workflow-Task: VC-001' }, false],
    ['Claude worker', 'Task', { subagent_type: 'impl-opus', prompt: 'Workflow-Task: VC-001\ndocs/specs/VC-001-export-csv.md' }, true],
    ['Codex critic', 'spawn_agent', { agent_type: 'product-critic', message: 'Workflow-Task: VC-001' }, false],
    ['generic role', 'Agent', { subagent_type: 'general-purpose', prompt: 'I am read-only' }, true],
    ['S ignores referenced M', 'Agent', { subagent_type: 'impl-sonnet', prompt: 'Workflow-Task: VC-002\nDo not touch VC-001' }, false],
    ['unknown task', 'spawn_agent', { agent_type: 'impl-opus', message: 'Workflow-Task: VC-999' }, true],
    ['followup', 'followup_task', { message: 'Workflow-Task: VC-001\nImplement' }, true],
    ['Claude followup', 'SendMessage', { content: 'Workflow-Task: VC-001\nImplement' }, true],
    ['rg pre', 'Bash', { command: 'rg --pre=evil foo' }, true],
    ['git external diff', 'Bash', { command: 'git diff --ext-diff' }, true],
  ];
  const invoke = (client, event, input) => {
    const cfg = json(d, client === 'claude' ? '.claude/settings.json' : '.codex/hooks.json');
    const h = cfg.hooks[event].flatMap(g => g.hooks).find(h => client === 'codex' || h.args[0].includes('orchestrator-guard.js'));
    const payload = JSON.stringify({ cwd: d, session_id: 'policy-' + client + path.basename(d), hook_event_name: event, ...input });
    const r = client === 'claude' ? cp.spawnSync(process.execPath, h.args.map(a => a.replace('${CLAUDE_PROJECT_DIR}', d)), { input: payload, encoding: 'utf8', cwd: d }) : cp.spawnSync(h.command, { shell: true, input: payload, encoding: 'utf8', cwd: d });
    if (r.status !== 0) throw new Error(client + ' hook exit ' + r.status + ' ' + r.stderr);
    return JSON.parse(r.stdout);
  };
  for (const client of ['claude', 'codex']) {
    invoke(client, 'UserPromptSubmit', { prompt: 'Workflow-Task: VC-001\nReference VC-002' });
    for (const [label, tool, args, denied] of cases) {
      const result = invoke(client, 'PreToolUse', { tool_name: tool, tool_input: args });
      check('T22 ' + client + ' ' + label, (result.hookSpecificOutput?.permissionDecision === 'deny') === denied);
    }
    check('T22 ' + client + ' nested helper denied', invoke(client, 'PreToolUse', { cwd: path.join(d, 'nested'), tool_name: 'Bash', tool_input: { command: 'node .claude/hooks/board.js' } }).hookSpecificOutput?.permissionDecision === 'deny');
  }
  write(d, 'docs/specs/VC-001-export-csv.md', approved);
  for (const client of ['claude', 'codex']) {
    check('T22 ' + client + ' approved Write', !invoke(client, 'PreToolUse', { tool_name: 'Write', tool_input: { file_path: 'src/a.js', content: 'x' } }).hookSpecificOutput);
    for (const [prompt, denied] of [
      ['Workflow-Task: VC-001\ndocs/specs/VC-001-export-csv.md', false],
      ['Workflow-Task: VC-001', true],
      ['VC-001 docs/specs/VC-001-export-csv.md', true],
    ]) check('T22 ' + client + ' approved brief ' + prompt, (invoke(client, 'PreToolUse', { tool_name: 'Agent', tool_input: { subagent_type: 'impl-opus', prompt } }).hookSpecificOutput?.permissionDecision === 'deny') === denied);
  }
  task('VC-003', 'M', 'discuss', 'docs/specs/VC-003-other.md');
  write(d, 'docs/specs/VC-003-other.md', FILLED_SPEC.replaceAll('VC-001', 'VC-003'));
  for (const client of ['claude', 'codex']) check('T22 ' + client + ' mixed approvals denied', invoke(client, 'PreToolUse', { tool_name: 'Agent', tool_input: { subagent_type: 'impl-opus', prompt: 'Workflow-Task: VC-001, VC-003\ndocs/specs/VC-001-export-csv.md docs/specs/VC-003-other.md' } }).hookSpecificOutput?.permissionDecision === 'deny');
  const policy = require(path.join(d, '.claude/hooks/workflow-policy.js'));
  for (const [label, text] of [['missing approval', approved.replace('approved: 2026-10-15 fixture', 'approved:')], ['wrong ID', approved.replace('id: VC-001', 'id: VC-003')]]) {
    write(d, 'docs/specs/VC-001-export-csv.md', text);
    check('T22 ' + label, !!policy.specIssue(d, { id: 'VC-001', data: { size: 'M', spec: 'docs/specs/VC-001-export-csv.md' } }));
  }
  for (const client of ['claude', 'codex']) {
    invoke(client, 'UserPromptSubmit', { prompt: 'Workflow-Task: VC-002' });
    task('VC-002', 'S', 'done', '');
    check('T22 ' + client + ' done evidence missing', invoke(client, 'Stop', {}).decision === 'block');
    check('T22 ' + client + ' bounded Stop', !invoke(client, 'Stop', { stop_hook_active: true }).decision);
    write(d, 'tasks/VC-002.md', read(d, 'tasks/VC-002.md') + '\n## Критерии приёмки\n- [x] результат\n## Приёмка\nnode --test: exit 0, 1 PASS\n');
    check('T22 ' + client + ' done evidence present', !invoke(client, 'Stop', {}).decision);
  }
});

safe('T23 memory and hook integrity', function () {
  const d = mk('memory-integrity');
  run(['install', d, '--target', 'both', '--no-design-skill']);
  check('T23 same base memory', read(d, '.claude/skills/workflow-memory/references/data.md') === read(d, '.agents/skills/workflow-memory/references/data.md'));
  write(d, 'docs/memory/project.md', 'project-owned memory');
  write(d, 'docs/memory/custom.md', 'project-owned lesson');
  const st = json(d, '.claude/settings.json');
  st.hooks.PreToolUse[0].matcher = 'Bash';
  st.hooks.Stop[0].hooks[0].async = true;
  write(d, '.claude/settings.json', JSON.stringify(st));
  check('T23 Claude narrowed/async hook detected', run(['status', d, '--target', 'claude']).status === 1);
  const codex = json(d, '.codex/hooks.json');
  codex.hooks.PreToolUse[0].hooks[0].if = 'Bash(echo *)';
  write(d, '.codex/hooks.json', JSON.stringify(codex));
  check('T23 Codex conditional hook detected', run(['status', d, '--target', 'codex']).status === 1);
  check('T23 update restores hooks', run(['update', d, '--target', 'both']).status === 0 && run(['status', d, '--target', 'both']).status === 0);
  const repaired = json(d, '.claude/settings.json');
  check('T23 matcher removed', !repaired.hooks.PreToolUse[0].matcher && !repaired.hooks.Stop[0].hooks[0].async);
  check('T23 project memory preserved on update', read(d, 'docs/memory/project.md') === 'project-owned memory');
  run(['uninstall', d, '--target', 'claude']);
  check('T23 Codex memory survives', read(d, '.agents/skills/workflow-memory/SKILL.md') !== null);
  run(['uninstall', d, '--target', 'codex']);
  check('T23 project memory preserved on uninstall', read(d, '.agents/skills/workflow-memory/SKILL.md') === null && read(d, 'docs/memory/project.md') === 'project-owned memory' && read(d, 'docs/memory/custom.md') === 'project-owned lesson');
});

safe('T24 state and path regressions', function () {
  const d = mk('state-regressions');
  run(['install', d, '--target', 'both', '--no-design-skill']);
  const policy = require(path.join(d, '.codex/workflow/workflow-policy.js'));
  const base = { cwd: d, session_id: 'new-task-' + path.basename(d), hook_event_name: 'PreToolUse' };
  policy.handle(d, { ...base, tool_name: 'Write', tool_input: { file_path: 'tasks/VC-004.md', content: 'x' } });
  write(d, 'tasks/VC-004.md', '---\nid: VC-004\nsize: S\nstatus: done\n---\n');
  check('T24 new done task retained for Stop', policy.handle(d, { ...base, hook_event_name: 'Stop' }).decision === 'block');
  const multi = { ...base, session_id: 'multi-' + path.basename(d) };
  for (const id of ['VC-005', 'VC-006']) write(d, 'tasks/' + id + '.md', '---\nid: ' + id + '\nsize: S\nstatus: in_progress\n---\n');
  policy.handle(d, { ...multi, tool_name: 'Read', tool_input: { file_path: 'README.md' } });
  for (const id of ['VC-005', 'VC-006']) write(d, 'tasks/' + id + '.md', read(d, 'tasks/' + id + '.md').replace('in_progress', 'done'));
  const stopped = policy.handle(d, { ...multi, hook_event_name: 'Stop' });
  check('T24 all implicitly selected done tasks retained', stopped.decision === 'block' && stopped.reason.includes('VC-005') && stopped.reason.includes('VC-006'));
  check('T24 session isolation', !policy.handle(d, { hook_event_name: 'Stop', cwd: d, session_id: 'unrelated' }).decision);
  check('T24 multiple tasks in header', policy.explicitIds('Workflow-Task: VC-005, VC-006\nReference VC-004').join(',') === 'VC-005,VC-006');
  check('T24 command overrides reference', policy.explicitIds('$task VC-005, leave VC-004 alone').join(',') === 'VC-005');
  check('T24 traversal planning denied', !policy.planningFile(d, d, 'docs/memory/../../../outside.md'));
  fs.mkdirSync(path.join(d, 'real-memory'));
  const linked = path.join(d, 'linked-project');
  fs.mkdirSync(path.join(linked, 'docs'), { recursive: true });
  fs.symlinkSync(path.join(d, 'real-memory'), path.join(linked, 'docs/memory'), process.platform === 'win32' ? 'junction' : 'dir');
  check('T24 planning directory link denied', !policy.planningFile(linked, linked, 'docs/memory/entry.md'));
  for (const entry of ['.claude/hooks/orchestrator-guard.js', '.codex/workflow/guard.js']) {
    const result = cp.spawnSync(process.execPath, [path.join(d, entry), 'pre'], { cwd: d, input: '{broken', encoding: 'utf8' });
    check('T24 malformed hook input ' + entry, result.status === 2 && result.stderr.includes('[workflow-kit]'));
  }
  const entries = [read(d, 'CLAUDE.md'), read(d, 'AGENTS.md')];
  check('T24 routing references memory in both clients', entries.every(text => text.includes('docs/memory/project.md') && text.includes('Workflow-Task')));
});

safe('local lifecycle', function () {
  const d = mk('local lifecycle');
  git(d, ['init', '-q']);
  const original = '# personal rule\n/local-note.txt\n';
  write(d, '.git/info/exclude', original);
  for (const file of ['AGENTS.md', 'CLAUDE.md', '.gitignore']) write(d, file, '# shared\n');
  git(d, ['add', '--', 'CLAUDE.md', '.gitignore']);
  write(d, 'app.js', 'module.exports = 1;\n');
  const args = ['--target', 'both', '--no-design-skill'];
  const preview = run(['install', d, ...args, '--local', '--dry-run']);
  check('local preview leaves repository untouched', preview.status === 0 && read(d, '.git/info/exclude') === original && !read(d, '.codex/hooks.json'));

  const install = run(['install', d, ...args, '--local']);
  check('local install both', install.status === 0, install.err);
  const exclude = read(d, '.git/info/exclude');
  write(d, 'tasks/VC-101.md', 'task');
  write(d, 'docs/memory/storage.md', 'lesson');
  write(d, '.claude/agents/team.md', 'team agent');
  const visible = git(d, ['add', '--dry-run', '.']).out;
  check('local dry-run add shows only application and user files', lines(visible).length === 3 &&
    ['app.js', 'AGENTS.md', '.claude/agents/team.md'].every(name => visible.includes(name)), visible);
  check('local shared instructions and gitignore kept', ['AGENTS.md', 'CLAUDE.md', '.gitignore'].every(file => read(d, file) === '# shared\n'));
  const event = cp.spawnSync(process.execPath, [path.join(d, '.codex/workflow/guard.js')], {
    encoding: 'utf8', input: JSON.stringify({ hook_event_name: 'SessionStart', cwd: d }),
  });
  check('local Codex injects project instructions at session start', event.status === 0 &&
    JSON.parse(event.stdout).hookSpecificOutput.additionalContext.includes('Читаемость обязательна'));
  check('local Claude has project rules and local hooks', read(d, '.claude/rules/workflow-kit.md').includes('Читаемость обязательна') &&
    Boolean(json(d, '.claude/settings.local.json').hooks.PreToolUse) && !read(d, '.claude/settings.json'));
  check('local update remembers mode and keeps excludes stable', run(['update', d, ...args]).status === 0 && read(d, '.git/info/exclude') === exclude);
  check('local status healthy', run(['status', d, ...args]).status === 0);
  write(d, '.git/info/exclude', original);
  check('local status detects missing block and update repairs it', run(['status', d, ...args]).status === 1 &&
    run(['update', d, ...args]).status === 0 && read(d, '.git/info/exclude') === exclude);
  const removeClaude = run(['uninstall', d, '--target', 'claude']);
  check('local partial uninstall preserves Codex and shared rules', removeClaude.status === 0 &&
    git(d, ['check-ignore', '-q', 'tasks/VC-101.md']).status === 0 && run(['status', d, '--target', 'codex']).status === 0);
  const removeCodex = run(['uninstall', d, '--target', 'codex']);
  check('local uninstall preserves private rules and documents', removeCodex.status === 0 &&
    read(d, '.git/info/exclude') === original && read(d, 'docs/memory/storage.md') === 'lesson' &&
    read(d, '.claude/agents/team.md') === 'team agent' && !read(d, '.claude/rules/workflow-kit.md') && !read(d, '.codex/hooks.json'));
});

safe('local conflicts', function () {
  const d = mk('local conflict');
  git(d, ['init', '-q']);
  write(d, '.codex/hooks.json', '{}\n');
  git(d, ['add', '--', '.codex/hooks.json']);
  const before = read(d, '.git/info/exclude');
  const result = run(['install', d, '--target', 'both', '--local', '--no-design-skill']);
  check('local detects tracked hook conflict before installing either client', result.status === 1 &&
    read(d, '.codex/hooks.json') === '{}\n' && read(d, '.git/info/exclude') === before && !read(d, '.claude/kit.json'));
  const e = mk('local visibility');
  git(e, ['init', '-q']);
  write(e, '.gitignore', '!/.codex/workflow/instructions.md\n');
  const negation = run(['install', e, '--local', '--target', 'both', '--no-design-skill']);
  check('local rejects higher-priority Git inclusion before writes', negation.status === 1 &&
    negation.err.includes('instructions.md') && !read(e, '.claude/kit.json'));
});

let failed = 0;
try {
  failed = results.filter((r) => r.indexOf('FAIL') === 0).length;
  process.stdout.write(results.join('\n') + '\n');
  process.stdout.write('ИТОГО: ' + (results.length - failed) + ' PASS, ' + failed + ' FAIL\n');
} finally {
  fs.rmSync(ROOT, { recursive: true, force: true });
}

process.exit(failed > 0 ? 1 : 0);
