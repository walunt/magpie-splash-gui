import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

// Splash 1.8+ ships no `splash` CLI; the app's bundled Python runs the server
// module directly. The server writes a serve record and, with SPLASH_APP_PID
// set, watches for the host's exit and stops itself.
export class Splash {
  constructor(options = {}) {
    this.options = options;
    this.baseURL = options.baseURL?.replace(/\/$/, '');
    this.external = Boolean(this.baseURL);
    this.apiKey = options.apiKey || (this.external ? 'local' : randomBytes(24).toString('hex'));
    this.active = 0;
    this.closed = false;
    this.idleAt = undefined;
  }

  get state() {
    if (this.external) return 'external';
    if (this.closed) return 'closed';
    if (this.starting) return 'starting';
    return this.child ? 'running' : 'stopped';
  }

  async ensure() {
    if (this.closed) throw new Error('Splash provider is closed');
    if (this.external) return;
    if (this.starting) return this.starting;
    if (this.child) return;
    this.starting = this.start();
    try { await this.starting; } finally { this.starting = undefined; }
  }

  async start() {
    if (this.stopping) await this.stopping;
    const port = await freePort();
    this.baseURL = `http://127.0.0.1:${port}/v1`;
    // Tests inject a fixture server via options.command; production spawns the
    // app's bundled Python running the server module.
    const command = this.options.command;
    // Serve records live in the user's Splash data directory, not the app bundle.
    const modelsDir = resolve((this.options.modelsDir || join(homedir(), 'Library/Application Support/Splash/models')).replace(/^~(?=\/|$)/, homedir()));
    const runtimeDir = join(modelsDir, '..', 'runtime');
    const args = command
      ? ['--port', String(port), '--model', this.options.model.id]
      : ['-u', '-P', '-m', 'server.server', this.options.model.root,
         '--model', this.options.model.id, '--binary', join(this.options.splashRoot, 'engine/splash'),
         '--port', String(port), '--serve-record', join(runtimeDir, `serve-${port}.json`),
         '--idle-release', 'off', '--api-key', this.apiKey,
         ...this.options.args ?? []];
    if (!command && !this.options.splashRoot) throw new Error('Splash managed mode needs splashRoot: the Splash.app resources directory');
    if (!command) await mkdir(runtimeDir, { recursive: true });
    const child = spawn(command || join(this.options.splashRoot, 'python/bin/python3'), args, {
      detached: true,
      stdio: ['ignore', 'ignore', 'pipe'],
      env: command ? { ...process.env } : {
        ...process.env,
        PYTHONPATH: this.options.splashRoot,
        SPLASH_API_KEY: this.apiKey,
        SPLASH_APP_PID: String(process.pid),
        PYTHONUNBUFFERED: '1',
      },
    });
    this.child = child;
    let failure;
    let stderr = '';
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-4096); });
    child.stdin?.on('error', () => {});
    const exited = new Promise(resolve => {
      child.once('error', error => { failure = error; resolve(); });
      child.once('exit', code => { failure ??= new Error(`Splash exited (${code}): ${stderr}`); resolve(); });
    });
    this.exited = exited;
    exited.then(() => { if (this.child === child) this.child = undefined; });
    const deadline = Date.now() + (this.options.startupMs ?? 600000);
    try {
      while (Date.now() < deadline) {
        if (failure) throw failure;
        if (this.closed) throw new Error('Splash provider is closed');
        try {
          const res = await fetch(`${this.baseURL}/models`, { headers: { authorization: `Bearer ${this.apiKey}` }, signal: AbortSignal.timeout(1000) });
          if (res.ok) {
            const list = await res.json();
            if (list.data?.some(m => m.owned_by === 'splash' && m.id === this.options.model.id)) return;
          }
        } catch {}
        await Promise.race([delay(100), exited]);
      }
      throw new Error(`Splash startup timed out after ${this.options.startupMs ?? 600000} ms: ${stderr}`);
    } catch (error) { await this.stop(); throw error; }
  }

  async stop() {
    clearTimeout(this.timer);
    this.idleAt = undefined;
    if (this.stopping) return this.stopping;
    const child = this.child;
    if (!child) return;
    this.child = undefined;
    this.stopping = this.exited;
    // The server and its engine share a process group; SIGTERM drains, then
    // escalate. SPLASH_APP_PID alone cannot stop it when the host lives on.
    try { process.kill(-child.pid, 'SIGTERM'); } catch (e) { if (e.code !== 'ESRCH') throw e; }
    const escalation = setTimeout(() => {
      try { process.kill(-child.pid, 'SIGKILL'); } catch {}
    }, 5000);
    escalation.unref?.();
    try { await this.stopping; } finally { clearTimeout(escalation); this.stopping = undefined; }
  }

  release() {
    this.active--;
    if (!this.active && !this.external && !this.closed && this.child) {
      const idleMs = this.options.idleMs ?? 300000;
      if (idleMs < 0) {
        // idleMs === -1 means "keep mounted": never schedule an idle release.
        this.idleAt = undefined;
      } else {
        this.idleAt = Date.now() + idleMs;
        this.timer = setTimeout(() => { void this.stop(); }, idleMs);
        this.timer.unref?.();
      }
    }
    this.options.onRelease?.();
  }

  async request(path, init = {}) {
    this.active++;
    clearTimeout(this.timer);
    this.idleAt = undefined;
    const controller = new AbortController();
    const signal = init.signal ? AbortSignal.any([init.signal, controller.signal]) : controller.signal;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      signal.removeEventListener('abort', finish);
      this.release();
    };
    try {
      signal.throwIfAborted();
      await this.ensure();
      signal.throwIfAborted();
      const headers = new Headers(init.headers);
      headers.set('authorization', `Bearer ${this.apiKey}`);
      const res = await fetch(this.baseURL + path, { ...init, headers, signal });
      if (!res.body) { finish(); return res; }
      const reader = res.body.getReader();
      signal.addEventListener('abort', finish, { once: true });
      if (signal.aborted) finish();
      const body = new ReadableStream({
        async pull(out) {
          try {
            const part = await reader.read();
            if (part.done) { finish(); out.close(); } else out.enqueue(part.value);
          } catch (error) { finish(); out.error(error); }
        },
        async cancel(reason) { try { await reader.cancel(reason); } finally { controller.abort(reason); finish(); } },
      });
      return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
    } catch (error) { finish(); throw error; }
  }

  async close() {
    this.closed = true;
    if (this.starting) await this.starting.catch(() => {});
    await this.stop();
  }
}