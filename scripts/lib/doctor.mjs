import { atStage, describeFailure } from './failures.mjs';
import { repositoryRoot, snapshot } from './git.mjs';
import { loadConfig } from './config.mjs';
import { openStore } from './store.mjs';

export function inspectProject({ cwd, dataRoot }) {
  const checks = {};
  const run = (name, code, action) => {
    try { checks[name] = atStage(code, action); }
    catch (error) { checks[name] = { status: 'failed', ...describeFailure(error) }; }
  };
  let root;
  run('worktree', 'git-worktree', () => {
    root = repositoryRoot(cwd);
    return { status: 'ok' };
  });
  if (root) {
    run('configuration', 'config-invalid', () => {
      const { enabled, stopReminder, diagnostics } = loadConfig(root);
      return { status: 'ok', enabled, stopReminder, diagnostics };
    });
    run('snapshot', 'git-snapshot', () => {
      const { complete, count, reason } = snapshot(root);
      return complete ? { status: 'ok', count } : { status: 'incomplete', count, reason };
    });
    if (dataRoot === undefined) checks.pluginData = { status: 'not-checked', reason: 'not-provided' };
    else run('pluginData', 'data-access', () => {
      const dir = openStore(dataRoot, root);
      return dir ? { status: 'present' } : { status: 'not-created' };
    });
  } else {
    for (const name of ['configuration', 'snapshot', 'pluginData']) checks[name] = { status: 'not-checked', reason: 'no-worktree' };
  }
  const values = Object.values(checks);
  const status = values.some(c => c.status === 'failed') ? 'failed' :
    values.some(c => c.status === 'incomplete') ? 'incomplete' : 'checked';
  return { status, node: process.version, checks, nativeCodexVerified: false,
    limits: 'Read-only checks in this process. They do not verify plugin installation, hook trust, native event delivery, model behavior, or plugin-data write access.' };
}
