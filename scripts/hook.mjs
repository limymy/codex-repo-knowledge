// This entry point runs when imported by the shell-neutral hook launcher.
import path from 'node:path';
import { beginDiagnostic, recordDiagnostic, diagnosticResult } from './lib/diagnostics.mjs';
import { failure, failureCode, failureOutput } from './lib/failures.mjs';
import { readHookInput } from './lib/hook-input.mjs';

let ticket = null;
let payload;
let output;
try {
  payload = await readHookInput(process.stdin);
  ticket = beginDiagnostic(payload);
  let runtime;
  try { runtime = await import('./lib/runtime.mjs'); }
  catch (error) { throw failure('runtime-init', error); }
  output = runtime.handleEvent(payload);
  const recorded = recordDiagnostic(ticket, 'completed', diagnosticResult(output));
  if (recorded && payload.hook_event_name === 'SessionStart') {
    const argv = ['node', path.join(runtime.PLUGIN_ROOT, 'scripts/rk.mjs'), 'diagnostics', '--cwd', ticket.root, '--data-dir', ticket.dataRoot];
    output.systemMessage = (output.systemMessage ? output.systemMessage + '\n' : '') + 'Repo Knowledge diagnostics recorded script execution only. Reader arguments (JSON data, not shell text): ' + JSON.stringify({ argv });
  }
} catch (error) {
  recordDiagnostic(ticket, 'failed', failureCode(error));
  output = failureOutput(error, payload?.hook_event_name);
}
process.stdout.write(`${JSON.stringify(output)}\n`);
