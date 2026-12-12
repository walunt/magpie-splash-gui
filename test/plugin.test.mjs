import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { setTimeout as delay } from 'node:timers/promises';
import Plugin from '../index.mjs';
import { ModelRunner } from '../models.mjs';

const server = new URL('./server.mjs', import.meta.url).pathname;
const model = id => ({ id, root: '.', args: [], limit: { context: 4096 } });

test('runner reports resident model, idle deadline and releases on demand', async () => {
  const runner = new ModelRunner({ command: server, idleMs: 60000 });
  try {
    assert.equal(runner.status().state, 'stopped');
    const response = await runner.request(model('a'), '/chat/completions', {});
    const pid = Number(response.headers.get('x-pid'));
    assert.deepEqual({ ...runner.status(), idleAt: undefined }, { model: 'a', state: 'running', active: 1, queued: 0, idleAt: undefined });
    assert.equal(runner.isRunning('a'), true);
    assert.equal(runner.isRunning('b'), false);
    await response.text();
    assert.ok(runner.status().idleAt > Date.now());
    await runner.release();
    await delay(100);
    assert.throws(() => process.kill(pid, 0));
    assert.equal(runner.status().state, 'stopped');
    assert.equal(runner.isRunning('a'), false);
  } finally { await runner.runtime?.close(); }
});

test('managed usage card shows status and offers actions only when supported', async () => {
  const plain = await Plugin({}, { modelsDir: '/nonexistent' });
  const usage = await plain.auth.usage(async () => undefined);
  assert.equal(usage.windows.length, 2);
  assert.ok(usage.windows.every(w => w.aside && typeof w.display === 'string' && w.used === undefined));
  assert.equal(usage.actions, undefined);

  const plugin = await Plugin({ magpie: { cardActions: true } }, { modelsDir: '/nonexistent' });
  assert.deepEqual((await plugin.auth.usage(async () => undefined)).actions.map(a => a.id), ['rescan']);
  assert.match((await plugin.auth.action(null, null, { id: 'rescan' })).message, /0/);
  assert.ok((await plugin.auth.action(null, null, { id: 'release' })).message);
  await assert.rejects(plugin.auth.action(null, null, { id: 'nope' }), /Unknown/);
});

test('null and empty options fall back to defaults', async () => {
  const plugin = await Plugin({}, { modelsDir: '/nonexistent', idleMs: null, args: null });
  assert.equal(plugin.auth.methods[0].keyless, true);
});

test('idleMs -1 keeps the model mounted without idle release', async () => {
  const plugin = await Plugin({}, { modelsDir: '/nonexistent', idleMs: -1 });
  assert.equal(plugin.auth.methods[0].keyless, true);
  const runner = new ModelRunner({ command: server, idleMs: -1 });
  try {
    const response = await runner.request(model('a'), '/chat/completions', {});
    await response.text();
    // idleAt stays undefined when keep-mounted is on; no idle timer is scheduled.
    assert.equal(runner.status().idleAt, undefined);
    // Wait briefly to confirm no idle release happens.
    await delay(200);
    const pid = Number(response.headers.get('x-pid'));
    assert.doesNotThrow(() => process.kill(pid, 0));
  } finally { await runner.runtime?.close(); }
});

async function panelOptions() {
  const context = { URL };
  vm.createContext(context);
  vm.runInContext(await readFile(new URL('../panel/options.js', import.meta.url), 'utf8'), context);
  return context.SplashOptions;
}

test('panel form round-trips options and clears fields with null', async () => {
  const { toForm, fromForm } = await panelOptions();
  const options = { idleMs: 90000, args: ['--max-memory=28G'], apiKey: 'secret', extra: 1 };
  const form = toForm(options);
  assert.equal(form.idleMinutes, '1.5');
  const { options: saved } = fromForm(form, options);
  assert.deepEqual(JSON.parse(JSON.stringify(saved)), { ...options, modelsDir: null, startupMs: null, splashRoot: null, concurrency: null });
  const cleared = fromForm({ ...form, args: '' }, options).options;
  assert.equal(cleared.args, null);
  assert.equal(cleared.apiKey, 'secret');
});

test('panel form validates input', async () => {
  const { toForm, fromForm } = await panelOptions();
  const base = toForm({});
  assert.equal(fromForm({ ...base, idleMinutes: '-1' }).errors.idleMinutes, 'positive');
  assert.equal(fromForm({ ...base, args: '--port=1' }).errors.args, 'reserved:--port');
  assert.equal(fromForm({ ...base, args: '--max-memory 28G' }).errors.args, 'line');
  // idleMinutes 0 means keep mounted: idleMs becomes -1.
  assert.equal(fromForm({ ...base, idleMinutes: '0' }).options.idleMs, -1);
  assert.equal(toForm({ idleMs: -1 }).idleMinutes, '0');
  const ok = fromForm({ ...base, modelsDir: '/custom/models', splashRoot: '/custom/splash' }).options;
  assert.equal(ok.modelsDir, '/custom/models');
  assert.equal(ok.splashRoot, '/custom/splash');
  // Invalid args in the form do not overwrite existing saved args.
  const invalid = fromForm({ ...base, args: '--port=1' }, { args: ['--keep'] });
  assert.equal(invalid.errors?.args, 'reserved:--port');
  const valid = fromForm({ ...base, args: '--max-memory=28G' }, {}).options;
  assert.deepEqual([...valid.args], ['--max-memory=28G']);
});
