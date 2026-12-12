import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fixture, hookProcess, plugin } from './helpers.mjs';
import { diagnosticStatus, beginDiagnostic, recordDiagnostic } from '../scripts/lib/diagnostics.mjs';
import { HOOK_INPUT_LIMIT } from '../scripts/lib/hook-input.mjs';

function raw(f, input) {
  const r = spawnSync(process.execPath, [path.join(plugin, 'scripts/hook.mjs')], { input, env: f.env, encoding: 'utf8', timeout: 6000 });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, '');
  return JSON.parse(r.stdout);
}
function expectSkip(result, event, code) {
  assert.deepEqual(Object.keys(result), ['systemMessage']);
  assert.ok(result.systemMessage.startsWith(`Repo Knowledge [${event} / ${code}]:`), result.systemMessage);
  assert.match(result.systemMessage, /no continuation requested/);
  assert.doesNotMatch(result.systemMessage, /SECRET|stack trace/);
}
test('the hook distinguishes transport, JSON and schema without echoing arbitrary values', t => {
  const f = fixture(t);
  for (const [input, code] of [
    [Buffer.from([0xc3, 0x28]), 'input-encoding'],
    ['{"SECRET":', 'input-json'],
    ['', 'input-json'],
    ['{"hook_event_name":5}', 'input-event'],
    [Buffer.alloc(HOOK_INPUT_LIMIT + 1, 32), 'input-limit'],
  ]) expectSkip(raw(f, input), 'input/unknown event', code);
  assert.deepEqual(raw(f, '{"hook_event_name":"SECRET"}'), {});
  assert.deepEqual(fs.readdirSync(f.data), []);
});
test('the Windows-facing stdin protocol accepts UTF-8 Chinese and an initial BOM', t => {
  const f = fixture(t);
  hookProcess(f, f.event('UserPromptSubmit'));
  f.write('app.js', 'export const value = 2;\n');
  const stop = JSON.stringify(f.event('Stop', { last_assistant_message: '完成。\n\n知识维护：文档=无需更新；笔记=无需更新' }));
  assert.deepEqual(raw(f, Buffer.from('\uFEFF' + stop, 'utf8')), {});
  const dir = path.join(f.data, 'repo-knowledge-state-v1');
  const file = fs.readdirSync(dir).find(n => /^[a-f0-9]{64}\.json$/.test(n));
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')).review.docs, 'not-needed');
});
test('configuration, host data path, state contention and snapshot have distinct codes', t => {
  const f = fixture(t);
  f.write('.repo-knowledge.json', '{"SECRET":true}');
  expectSkip(hookProcess(f, f.event('Stop')), 'Stop', 'config-invalid');
  assert.deepEqual(fs.readdirSync(f.data), []);
  f.write('.repo-knowledge.json', '{"diagnostics":true}');
  expectSkip(hookProcess(f, f.event('Stop'), { PLUGIN_DATA: '', CLAUDE_PLUGIN_DATA: '' }), 'Stop', 'data-missing');
  expectSkip(hookProcess(f, f.event('Stop'), { PLUGIN_DATA: f.repo }), 'Stop', 'data-unsafe');
  const notDir = path.join(f.home, 'SECRET-file'); fs.writeFileSync(notDir, '');
  expectSkip(hookProcess(f, f.event('Stop'), { PLUGIN_DATA: notDir }), 'Stop', 'data-access');
  hookProcess(f, f.event('UserPromptSubmit'));
  const dir = path.join(f.data, 'repo-knowledge-state-v1');
  const key = fs.readdirSync(dir).find(n => /^[a-f0-9]{64}\.json$/.test(n)).slice(0, -5);
  const lock = path.join(dir, key + '.lock');
  fs.writeFileSync(lock, 'another owner');
  expectSkip(hookProcess(f, f.event('Stop')), 'Stop', 'state-busy');
  assert.equal(fs.readFileSync(lock, 'utf8'), 'another owner');
  fs.unlinkSync(lock);
  fs.writeFileSync(path.join(f.repo, '.git', 'index'), 'SECRET-invalid-index');
  expectSkip(hookProcess(f, f.event('Stop')), 'Stop', 'git-snapshot');
  const last = diagnosticStatus({ cwd: f.repo, dataRoot: f.data }).events.at(-1);
  assert.equal(last.result, 'git-snapshot');
  assert.equal(last.stage, 'snapshot');
});
test('absence of a turn ID or baseline remains a normal Stop no-op', t => {
  const f = fixture(t);
  assert.deepEqual(hookProcess(f, f.event('Stop')), {});
  hookProcess(f, f.event('UserPromptSubmit'));
  assert.deepEqual(hookProcess(f, f.event('Stop', { turn_id: undefined })), {});
  assert.deepEqual(hookProcess(f, f.event('Stop', { turn_id: 'different-turn' })), {});
});
test('legacy diagnostic records remain readable alongside new categories', t => {
  const f = fixture(t);
  f.write('.repo-knowledge.json', '{"diagnostics":true}');
  const event = f.event('Stop');
  const ticket = beginDiagnostic(event, f.env);
  assert.ok(recordDiagnostic(ticket, 'failed', 'runtime-error'));
  assert.ok(recordDiagnostic(ticket, 'failed', 'state-write'));
  assert.deepEqual(diagnosticStatus({ cwd: f.repo, dataRoot: f.data }).events.map(e => e.stage), [undefined, 'runtime', 'state-write']);
  assert.equal(recordDiagnostic(ticket, 'failed', 'SECRET'), false);
});
