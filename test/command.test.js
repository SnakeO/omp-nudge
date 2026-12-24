import { test, expect } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import nudge from '../index.js';

test('default on, persistent toggle, explicit settings and process override', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'omp-nudge-'));
  const previous = { PI_CODING_AGENT_DIR: process.env.PI_CODING_AGENT_DIR, OMP_NUDGE: process.env.OMP_NUDGE };
  function load() {
    let command, stop;
    nudge({
      registerCommand(name, spec) { if (name === 'nudge') command = spec.handler; },
      on(name, handler) { if (name === 'session_stop') stop = handler; },
    });
    async function run(args) {
      let notice;
      await command(args, { ui: { notify(text) { notice = text; } } });
      return notice;
    }
    return { stop, run };
  }
  try {
    process.env.PI_CODING_AGENT_DIR = dir;
    delete process.env.OMP_NUDGE;
    const a = load();
    expect(await a.run('status')).toContain('on');
    expect(await a.run('')).toContain('off');
    const b = load();
    expect(await b.run('status')).toContain('off');
    expect(await b.run('off')).toContain('off');
    expect(await b.run('invalid')).toContain('Usage');
    expect(await a.stop({}, {})).toBeUndefined();
    expect(await b.run('')).toContain('on');
    expect(await a.run('on')).toContain('on');
    process.env.OMP_NUDGE = '0';
    expect(await load().run('on')).toContain('off');
    delete process.env.OMP_NUDGE;
    expect(await load().run('status')).toContain('on');
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    rmSync(dir, { recursive: true });
  }
});
