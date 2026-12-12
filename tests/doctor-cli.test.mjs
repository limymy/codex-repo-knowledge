import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { directoryFixture, fixture, hookProcess, plugin } from './helpers.mjs';

const cli = (f, command, args = [], env = {}) => spawnSync(process.execPath,
  [path.join(plugin, 'scripts/rk.mjs'), command, '--cwd', f.repo, ...args],
  { env: { ...f.env, PLUGIN_DATA: '', CLAUDE_PLUGIN_DATA: '', ...env }, encoding: 'utf8', timeout: 12000 });
const output = r => JSON.parse(r.stdout);

test('doctor separates checks, does not create data and does not reveal local paths', t => {
  const f = fixture(t);
  const initial = cli(f, 'doctor');
  assert.equal(initial.status, 0, initial.stderr);
  const result = output(initial);
  assert.equal(result.nativeCodexVerified, false);
  assert.equal(result.checks.worktree.status, 'ok');
  assert.equal(result.checks.configuration.status, 'ok');
  assert.equal(result.checks.snapshot.status, 'ok');
  assert.equal(result.checks.pluginData.status, 'not-checked');
  const absentData = path.join(f.home, 'not-created');
  assert.equal(output(cli(f, 'doctor', ['--data-dir', absentData])).checks.pluginData.status, 'not-created');
  assert.equal(fs.existsSync(absentData), false);
  assert.ok(!initial.stdout.includes(f.repo));
  assert.deepEqual(fs.readdirSync(f.data), []);
});
test('doctor reports Git worktree failure and checks independent stages when configuration is bad', t => {
  const nonRepo = directoryFixture(t);
  const missing = cli(nonRepo, 'doctor');
  assert.equal(missing.status, 1);
  assert.equal(output(missing).checks.worktree.code, 'git-worktree');
  assert.equal(output(missing).checks.snapshot.reason, 'no-worktree');
  const f = fixture(t);
  f.write('.repo-knowledge.json', '{"SECRET":false}');
  const result = cli(f, 'doctor', ['--data-dir', f.repo]);
  assert.equal(result.status, 1);
  assert.equal(output(result).checks.configuration.code, 'config-invalid');
  assert.equal(output(result).checks.snapshot.status, 'ok');
  assert.equal(output(result).checks.pluginData.code, 'data-unsafe');
  assert.doesNotMatch(result.stdout, /SECRET/);
  assert.equal(fs.existsSync(path.join(f.repo, 'repo-knowledge-state-v1')), false);
});
test('doctor distinguishes expected snapshot boundaries from failures', t => {
  const f = fixture(t);
  f.write('large.bin', Buffer.alloc(1024 * 1024 + 1));
  const result = cli(f, 'doctor');
  assert.equal(result.status, 0);
  assert.equal(output(result).status, 'incomplete');
  assert.equal(output(result).checks.snapshot.reason, 'byte-budget');
});
test('diagnostics distinguishes not created, data path failure, events and corrupt logs', t => {
  const f = fixture(t);
  const args = ['--data-dir', f.data];
  f.write('.repo-knowledge.json', '{"diagnostics":true}');
  const missingPath = cli(f, 'diagnostics');
  assert.equal(missingPath.status, 1);
  assert.equal(output(missingPath).error.code, 'data-missing');
  const empty = output(cli(f, 'diagnostics', args));
  assert.equal(empty.enabled, true);
  assert.equal(empty.recordStatus, 'no-state-directory');
  assert.deepEqual(fs.readdirSync(f.data), []);
  hookProcess(f, f.event('UserPromptSubmit'));
  const dir = path.join(f.data, 'repo-knowledge-state-v1');
  const name = fs.readdirSync(dir).find(n => n.startsWith('diagnostics-'));
  const file = path.join(dir, name);
  const good = fs.readFileSync(file);
  assert.equal(output(cli(f, 'diagnostics', args)).recordStatus, 'present');
  assert.deepEqual(fs.readFileSync(file), good);
  fs.writeFileSync(file, 'SECRET_DIAGNOSTIC');
  const broken = cli(f, 'diagnostics', args);
  assert.equal(broken.status, 1);
  assert.equal(output(broken).error.code, 'diagnostics-read');
  assert.doesNotMatch(broken.stdout + broken.stderr, /SECRET_DIAGNOSTIC/);
});
test('the review and note commands retain specific usage and configuration messages', t => {
  const f = fixture(t);
  const args = ['--docs', 'updated', '--notes', 'not-needed', '--reason', 'A local test', '--turn-state-id', 'a'.repeat(64)];
  const noData = cli(f, 'review', args);
  assert.equal(noData.status, 1);
  assert.match(noData.stderr, /data-missing/);
  const stale = cli(f, 'review', [...args, '--data-dir', f.data]);
  assert.equal(stale.status, 1);
  assert.match(stale.stderr, /review-unavailable/);
  f.write('.repo-knowledge.json', '{"SECRET":true}');
  const notes = cli(f, 'check-notes');
  assert.equal(notes.status, 1);
  assert.match(notes.stderr, /config-invalid/);
  assert.doesNotMatch(notes.stderr, /SECRET/);
});
