import { Splash } from './lifecycle.mjs';

export class ModelRunner {
  constructor(options, getAuth) { this.options = options; this.getAuth = getAuth; this.queue = []; this.runtime = undefined; this.switching = false; this.lastError = undefined; }
  isRunning(id) {
    return this.runtime?.options.model?.id === id && ['starting', 'running'].includes(this.runtime.state);
  }
  status() {
    const runtime = this.runtime;
    const state = runtime && runtime.state !== 'closed' ? runtime.state : 'stopped';
    return {
      model: state === 'stopped' ? undefined : runtime.options.model?.id,
      state,
      active: runtime?.active ?? 0,
      queued: this.queue.length,
      idleAt: state === 'running' ? runtime.idleAt : undefined,
    };
  }
  // Stops the resident process now; in-flight streams end with an error and queued requests restart it.
  async release() {
    await this.runtime?.stop();
  }
  request(model, path, init) {
    return new Promise((resolve, reject) => {
      const item = { model, path, init, resolve, reject };
      if (init.signal?.aborted) return reject(init.signal.reason);
      item.abort = () => {
        const index = this.queue.indexOf(item);
        if (index >= 0) { this.queue.splice(index, 1); reject(init.signal.reason); this.drain(); }
      };
      init.signal?.addEventListener('abort', item.abort, { once: true });
      this.queue.push(item);
      void this.drain();
    });
  }
  async drain() {
    if (this.switching || !this.queue.length) return;
    const first = this.queue[0];
    const currentId = this.runtime?.options?.model?.id;
    if (currentId !== first.model.id) {
      if (this.runtime?.active) return;
      this.switching = true;
      try {
        await this.runtime?.close();
        this.runtime = new Splash({ ...this.options, model: first.model,
          onRelease: () => { void this.drain(); },
        });
        this.lastError = undefined;
      } catch (error) {
        this.lastError = error;
        throw error;
      } finally { this.switching = false; }
    }
    while (this.queue.length && this.queue[0].model.id === this.runtime?.options?.model?.id) {
      const item = this.queue.shift();
      item.init.signal?.removeEventListener('abort', item.abort);
      this.runtime.request(item.path, item.init).then(item.resolve, item.reject);
    }
    if (!this.runtime?.active && this.queue.length) void this.drain();
  }
}
