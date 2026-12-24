import { expect, test } from 'bun:test';
import { makeStopHandler } from '../index.js';

const unfinished = 'My JSON.parse failed on SSE format. Let me parse properly:';
function fixture(text = unfinished) {
  const controller = new AbortController();
  const event = {
    signal: controller.signal, stop_hook_active: false,
    last_assistant_message: { role: 'assistant', stopReason: 'stop', content: [{ type: 'text', text }] },
  };
  const ctx = {
    agent: { kind: 'main' }, modelRegistry: { getApiKeyForProvider: async () => 'test' },
    hasPendingMessages: () => false, getAsyncJobSnapshot: () => null,
    getPendingPlanReview: () => undefined, getPendingToolApprovals: () => [],
  };
  const sent = [];
  const run = makeStopHandler(async (_url, options) => {
    sent.push(JSON.parse(options.body).state);
    return api.reply();
  });
  const api = {
    event, ctx, controller, sent, run: () => run(event, ctx),
    reply: () => decision('nudge', 0.99),
  };
  return api;
}

function decision(choice, nudge) {
  return Response.json({ answers: { action: { choice, probabilities: { nudge, stop: 1 - nudge } } } });
}

test('request one continuation for an abandoned action, not a chain', async () => {
  const f = fixture();
  expect(await f.run()).toMatchObject({ continue: true, additionalContext: expect.stringContaining('not user approval') });
  f.event.stop_hook_active = true;
  expect(await f.run()).toBeUndefined();
  expect(f.sent).toEqual([unfinished]);
});

test('send only the final text tail, never thinking or preceding messages', async () => {
  const f = fixture('x'.repeat(500) + unfinished + '\n');
  f.event.last_assistant_message.content.unshift({ type: 'thinking', thinking: 'private' });
  await f.run();
  expect(f.sent).toEqual(['x'.repeat(200 - unfinished.length) + unfinished]);
});

for (const [name, change] of Object.entries({
  'cancelled': f => f.controller.abort(),
  'error': f => f.event.last_assistant_message.stopReason = 'error',
  'interrupted': f => f.event.last_assistant_message.stopReason = 'aborted',
  'tool call': f => f.event.last_assistant_message.content.push({ type: 'toolCall' }),
  'queued user input': f => f.ctx.hasPendingMessages = () => true,
  'background job': f => f.ctx.getAsyncJobSnapshot = () => ({ running: [{}] }),
  'approval': f => f.ctx.getPendingToolApprovals = () => [{}],
  'plan review': f => f.ctx.getPendingPlanReview = () => ({}),
  'subagent': f => f.ctx.agent.kind = 'sub',
  'question': f => f.event.last_assistant_message.content[0].text = 'Should I continue?',
  'empty': f => f.event.last_assistant_message.content = [],
})) {
  test(`skip ${name} before contacting Jev`, async () => {
    const f = fixture();
    change(f);
    expect(await f.run()).toBeUndefined();
    expect(f.sent).toEqual([]);
  });
}

for (const [name, reply] of Object.entries({
  'finished answer': () => decision('stop', 0.01),
  'uncertain colon': () => decision('nudge', 0.56),
  'invalid probability': () => decision('nudge', '1'),
  'rate limit': () => new Response(null, { status: 429 }),
  'broken JSON': () => new Response('{'),
  'unreachable service': () => { throw new Error('offline'); },
  'cancellation during classification': f => { f.controller.abort(); return decision('nudge', 1); },
  'new user input during classification': f => { f.ctx.hasPendingMessages = () => true; return decision('nudge', 1); },
})) {
  test(`no continuation on ${name}`, async () => {
    const f = fixture();
    f.reply = () => reply(f);
    expect(await f.run()).toBeUndefined();
    expect(f.sent).toHaveLength(1);
  });
}
