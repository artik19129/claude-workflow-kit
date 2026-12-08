'use strict';

// Optional integration test. Uses the locally installed CLI and an isolated profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const { spawn, execFileSync, spawnSync } = require('node:child_process');
const { once } = require('node:events');

async function listHooks(project, profile) {
  const child = spawn('codex', ['app-server'], {
    cwd: project,
    env: { ...process.env, CODEX_HOME: profile },
    stdio: ['pipe', 'pipe', 'inherit'],
    windowsHide: true,
  });
  const closed = once(child, 'close');
  const lines = readline.createInterface({ input: child.stdout });
  const send = message => child.stdin.write(JSON.stringify(message) + '\n');
  const timeout = setTimeout(() => child.kill(), 30000);
  try {
    await once(child, 'spawn');
    send({ id: 1, method: 'initialize', params: {
      clientInfo: { name: 'workflow-kit-smoke', version: '1' },
      capabilities: { experimentalApi: true },
    } });
    for await (const line of lines) {
      const message = JSON.parse(line);
      if (message.error) throw new Error(JSON.stringify(message.error));
      if (message.id === 1) {
        send({ method: 'initialized' });
        send({ id: 2, method: 'hooks/list', params: { cwds: [project] } });
      }
      if (message.id === 2) return message.result.data[0].hooks;
    }
    throw new Error('Codex closed before returning hooks/list');
  } finally {
    clearTimeout(timeout);
    lines.close();
    child.kill();
    await closed;
  }
}

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "workflow-kit O'Brien "));
  try {
    const project = path.join(temp, 'project');
    const profile = path.join(temp, 'profile');
    const cwd = path.join(project, 'src');
    fs.mkdirSync(cwd, { recursive: true });
    fs.mkdirSync(profile);
    fs.writeFileSync(path.join(profile, 'config.toml'),
      '[projects.' + JSON.stringify(project) + ']\ntrust_level = "trusted"\n');
    execFileSync('git', ['init', '-q', project]);
    execFileSync(process.execPath, [path.join(__dirname, '../install.js'), 'install', project,
      '--target', 'codex', '--node', process.execPath, '--no-design-skill']);
    fs.writeFileSync(path.join(project, 'tasks/VC-001.md'),
      '---\nid: VC-001\nsize: M\nstatus: discuss\nspec:\n---\n');

    const hooks = await listHooks(project, profile);
    const source = path.join(project, '.codex/hooks.json');
    const installed = hooks.filter(h => h.source === 'project' && path.resolve(h.sourcePath) === source && h.enabled);
    assert.deepEqual(installed.map(h => h.eventName).sort(), ['preToolUse', 'sessionStart', 'stop', 'userPromptSubmit']);
    // Execute the command resolved by Codex. Trust decisions belong to the client.
    const guard = installed.find(h => h.eventName === 'preToolUse');
    for (const [file, denied] of [['app.js', true], ['../docs/memory/project.md', false]]) {
      const event = { cwd, hook_event_name: 'PreToolUse', tool_name: 'apply_patch',
        tool_input: { command: '*** Begin Patch\n*** Add File: ' + file + '\n+x\n*** End Patch' } };
      const result = spawnSync(guard.command, {
        cwd, shell: true, input: JSON.stringify(event), encoding: 'utf8', timeout: 10000,
      });
      assert.equal(result.status, 0, result.stderr);
      const output = JSON.parse(result.stdout);
      if (denied) assert.equal(output.hookSpecificOutput?.permissionDecision, 'deny');
      else assert.deepEqual(output, {});
    }
    console.log('PASS: Codex discovered four hooks. The resolved guard denied code and allowed planning.');
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
