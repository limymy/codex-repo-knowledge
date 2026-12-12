import { diagnosticStatus } from './lib/diagnostics.mjs';
import { parseArgs } from 'node:util';
import path from 'node:path';
import { repositoryRoot } from './lib/git.mjs';
import { inspectProject } from './lib/doctor.mjs';
import { atStage, describeFailure } from './lib/failures.mjs';
import { checkNotes } from './lib/notes.mjs';
try {
  const { values: v, positionals } = parseArgs({ allowPositionals: true, strict: true, options: {
    cwd: { type: 'string' }, 'data-dir': { type: 'string' }, key: { type: 'string' }, 'turn-state-id': { type: 'string' },
    docs: { type: 'string' }, notes: { type: 'string' }, reason: { type: 'string' },
    help: { type: 'boolean' },
  } });
  if (v.help || positionals.length === 0) {
    console.log('Repo Knowledge\n  doctor --cwd <repo> [--data-dir <actual PLUGIN_DATA>]\n  diagnostics --cwd <repo> --data-dir <actual PLUGIN_DATA>\n  check-notes --cwd <repo>\n  review --data-dir <PLUGIN_DATA> --turn-state-id <turn-state-id> --docs <outcome> --notes <outcome> --reason <reason>\nOutcomes: updated | not-needed | deferred. Review writes plugin data only.');
  } else if (positionals.length !== 1) throw new Error('Expected exactly one subcommand');
  else if (positionals[0] === 'review') {
    if (v.key !== undefined && v['turn-state-id'] !== undefined) throw new Error('Use one turn-state identifier option, not both');
    const { recordReview } = await import('./lib/runtime.mjs');
    console.log(JSON.stringify(recordReview({ dataRoot: v['data-dir'], key: v['turn-state-id'] ?? v.key, docs: v.docs, notes: v.notes, reason: v.reason }), null, 2));
  }
  else if (positionals[0] === 'diagnostics' || positionals[0] === 'doctor') {
    const args = { cwd: path.resolve(v.cwd || process.cwd()), dataRoot: v['data-dir'] ?? (process.env.PLUGIN_DATA || process.env.CLAUDE_PLUGIN_DATA || undefined) };
    const result = positionals[0] === 'doctor' ? inspectProject(args) : diagnosticStatus(args);
    console.log(JSON.stringify(result, null, 2));
    if (result.status === 'failed' || result.status === 'unavailable') process.exitCode = 1;
  } else if (positionals[0] === 'check-notes') {
    const root = atStage('git-worktree', () => repositoryRoot(path.resolve(v.cwd || process.cwd())));
    const result = checkNotes(root);
    console.log(JSON.stringify(result, null, 2));
    if (result.errors.length) process.exitCode = 1;
  } else throw new Error('Unknown subcommand');
} catch (error) {
  const { code, stage, message } = describeFailure(error);
  console.error(code === 'runtime-error' ? `Repo Knowledge: ${error.message}` : `Repo Knowledge [${stage} / ${code}]: ${message}`);
  process.exitCode = 1;
}
