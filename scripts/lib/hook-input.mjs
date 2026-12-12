import { failure } from './failures.mjs';
import { isRecord } from './io.mjs';

export const HOOK_INPUT_LIMIT = 1024 * 1024;
export async function readHookInput(input) {
  let bytes = 0;
  const chunks = [];
  try {
    for await (const chunk of input) {
      bytes += chunk.length;
      if (bytes > HOOK_INPUT_LIMIT) break;
      chunks.push(chunk);
    }
  } catch (error) { throw failure('input-read', error); }
  if (bytes > HOOK_INPUT_LIMIT) throw failure('input-limit');
  let text;
  // Fatal decoding prevents silent replacement of malformed bytes. TextDecoder
  // also accepts a single initial UTF-8 BOM; UTF-16 remains invalid input.
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, bytes)); }
  catch (error) { throw failure('input-encoding', error); }
  let payload;
  try { payload = JSON.parse(text); }
  catch (error) { throw failure('input-json', error); }
  if (!isRecord(payload) || typeof payload.hook_event_name !== 'string' || !payload.hook_event_name.trim()) throw failure('input-event');
  return payload;
}
