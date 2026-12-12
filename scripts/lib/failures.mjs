// One closed vocabulary for host messages and opt-in records. Never interpolate
// caught exception text, payload values, paths, or Git output into either.
const entries = {
  'input-read': ['input', 'Could not read the hook input from Codex.'],
  'input-limit': ['input', 'The hook input exceeded 1 MiB.'],
  'input-encoding': ['input', 'The hook input is not valid UTF-8.'],
  'input-json': ['input', 'Codex hook input is empty or is not valid JSON.'],
  'input-event': ['input', 'The hook input is missing a valid event name.'],
  'runtime-init': ['startup', 'Could not load the installed plugin runtime or its bundled resources. Check the installed plugin version.'],
  'git-worktree': ['workspace', 'Could not open a Git worktree from this directory. Check the project path and Git in this environment.'],
  'config-invalid': ['configuration', 'Could not read or validate .repo-knowledge.json or its configured directories. Check the project configuration.'],
  'git-snapshot': ['snapshot', 'Could not complete the Git snapshot. Run the read-only doctor check in the same project.'],
  'data-missing': ['state-directory', 'Codex did not supply a usable absolute PLUGIN_DATA directory. Check the plugin installation and host environment.'],
  'data-unsafe': ['state-directory', 'The plugin data directory is inside the project or violates path safety checks. Check the host-provided data location.'],
  'data-access': ['state-directory', 'Could not access or prepare the plugin data directory. Check the desktop host permissions.'],
  'state-busy': ['state-lock', 'The turn state is already locked. Try a new turn; do not remove a lock while a session is active.'],
  'state-lock': ['state-lock', 'Could not acquire or release the turn state lock. Check the plugin data directory permissions.'],
  'state-read': ['state-read', 'Could not read or validate the saved turn state. Try a new turn; if it recurs, check the plugin data directory.'],
  'state-write': ['state-write', 'Could not save the turn state. Check plugin data directory permissions and available space.'],
  'diagnostics-read': ['diagnostics', 'Could not read or validate the local diagnostic records. Do not share the raw record file.'],
  'review-unavailable': ['review', 'The review state is missing, expired, or no longer belongs to an enabled project. Use the normal final status in the current turn.'],
  'runtime-error': ['runtime', 'An unexpected plugin error interrupted the hook.'],
};
const knownEvents = ['SessionStart', 'UserPromptSubmit', 'Stop'];
export const safeEvent = event => knownEvents.includes(event) ? event : null;
export const isFailureCode = code => typeof code === 'string' && Object.hasOwn(entries, code);
export const failureStage = code => isFailureCode(code) ? entries[code][0] : null;

class HookFailure extends Error {
  constructor(code, cause) {
    super(entries[code][1], { cause });
    this.code = code;
  }
}
export function failure(code, cause) {
  return new HookFailure(isFailureCode(code) ? code : 'runtime-error', cause);
}
export function atStage(code, action) {
  try { return action(); }
  catch (error) { throw error instanceof HookFailure ? error : failure(code, error); }
}
export const failureCode = error => error instanceof HookFailure ? error.code : 'runtime-error';
export function describeFailure(error) {
  const code = failureCode(error);
  return { code, stage: failureStage(code), message: entries[code][1] };
}
export function failureOutput(error, event) {
  const { code, message } = describeFailure(error);
  const label = safeEvent(event) ?? 'input/unknown event';
  return { systemMessage: `Repo Knowledge [${label} / ${code}]: ${message} Hook skipped; no continuation requested.` };
}
