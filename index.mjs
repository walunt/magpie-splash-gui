import { Splash } from './lifecycle.mjs';
import { discoverModels, defaultModelsDir } from './discovery.mjs';
import { ModelRunner } from './models.mjs';

const locale = process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || Intl.DateTimeFormat().resolvedOptions().locale || '';
const t = /^zh/i.test(locale) ? zh => zh : (_zh, en) => en;

// Nominal provider API base. Managed mode never connects here: the plugin
// spawns a server on a dynamic loopback port and forwards requests to it.
// This value only satisfies the OpenCode provider config schema.
const NOMINAL_BASE = 'http://127.0.0.1:8000/v1';

// The settings panel writes null for cleared fields so they reset whether Magpie merges or replaces options.
function normalize(options) {
  return Object.fromEntries(Object.entries(options ?? {}).filter(([, value]) => value !== null && value !== ''));
}

function minutes(ms) {
  const value = Math.max(1, Math.ceil(ms / 60000));
  return t(`约 ${value} 分钟后释放`, `releases in about ${value} min`);
}

export default async function SplashPlugin(input, rawOptions = {}) {
  const options = normalize(rawOptions);
  for (const key of ['startupMs']) {
    if (options[key] !== undefined && (!Number.isFinite(options[key]) || options[key] <= 0)) throw new Error(`Splash ${key} must be positive`);
  }
  if (options.idleMs !== undefined && !(Number.isFinite(options.idleMs) && (options.idleMs === -1 || options.idleMs > 0))) {
    throw new Error('Splash idleMs must be positive or -1 (keep mounted)');
  }
  if (options.concurrency !== undefined && !(Number.isInteger(options.concurrency) && options.concurrency >= 1 && options.concurrency <= 8)) {
    throw new Error('Splash concurrency must be an integer between 1 and 8');
  }
  const splashRoot = options.splashRoot || '/Applications/Splash.app/Contents/Resources/splash';
  const runner = new ModelRunner({ ...options, splashRoot });
  let catalog = new Map();
  let scanning;

  async function scan() {
    const installed = await discoverModels(options.modelsDir || defaultModelsDir);
    catalog = new Map(installed.map(model => [model.id, { ...model,
      name: model.id, reasoning: model.reasoning?.thinks ?? true, tool_call: true,
      modalities: { input: model.vision ? ['text', 'image'] : ['text'], output: ['text'] },
      limit: { context: model.context ?? 1048576, output: Math.min(32768, Math.floor((model.context ?? 1048576) / 4)) },
      variants: Object.fromEntries((model.reasoning?.efforts?.length ? model.reasoning.efforts : ['low', 'high', 'xhigh']).map(effort => [effort, { reasoningEffort: effort }])),
    }]));
    return Object.fromEntries([...catalog].map(([id, { root, context, vision, ...model }]) => [id, model]));
  }
  // Concurrent callers share one disk scan.
  function refresh() {
    return scanning ??= scan().finally(() => { scanning = undefined; });
  }

  await refresh();
  return {
    config: async cfg => {
      cfg.provider ??= {};
      cfg.provider.splash ??= { name: 'Splash', npm: '@ai-sdk/openai-compatible', api: NOMINAL_BASE, models: await refresh() };
    },
    provider: {
      id: 'splash',
      async models() {
        const models = await refresh();
        return Object.fromEntries(Object.entries(models).map(([id, model]) => [id, {
          ...model, api: { id, url: NOMINAL_BASE, npm: '@ai-sdk/openai-compatible' },
          capabilities: { reasoning: true, toolcall: true, attachment: model.modalities.input.includes('image'), input: { text: true, image: model.modalities.input.includes('image') }, output: { text: true } },
          cost: { input: 0, output: 0, cache: { read: 0, write: 0 } },
        }]));
      },
    },
    auth: {
      provider: 'splash',
      icon: 'data:image/png;base64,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',
      methods: [{ type: 'api', label: t('启用本地 Splash', 'Enable local Splash'), keyless: true,
        async authorize() { return { type: 'success', key: 'local', metadata: { email: 'Splash' } }; },
      }],
      async action(_getAuth, _provider, { id }) {
        if (id === 'release') {
          const { model } = runner.status();
          await runner.release();
          return { message: model ? t(`已释放 ${model}`, `Released ${model}`) : t('没有驻留的模型', 'No model was loaded') };
        }
        if (id === 'rescan') {
          await refresh();
          return { message: t(`找到 ${catalog.size} 个模型`, `Found ${catalog.size} models`) };
        }
        throw new Error(`Unknown Splash action: ${id}`);
      },
      async loader(getAuth) {
        return {
          baseURL: NOMINAL_BASE,
          async fetch(request, init = {}) {
            const url = new URL(typeof request === 'string' || request instanceof URL ? request : request.url);
            const root = new URL(NOMINAL_BASE);
            if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname.replace(/\/$/, '') + '/')) throw new Error('Unexpected Splash request URL');
            const path = url.pathname.slice(root.pathname.replace(/\/$/, '').length) + url.search;
            if (path === '/models' && (!init.method || init.method === 'GET')) {
              await refresh();
              return Response.json({ object: 'list', data: [...catalog.keys()].map(id => ({ id, object: 'model', owned_by: 'splash' })) });
            }
            let body;
            try {
              body = JSON.parse(typeof init.body === 'string' ? init.body : new TextDecoder().decode(init.body));
            } catch {
              return Response.json({ error: { message: 'Invalid JSON request body', type: 'invalid_request_error' } }, { status: 400 });
            }
            // Rescan only when a process has to start, so its arguments come from the current install.
            if (!catalog.has(body.model) || !runner.isRunning(body.model)) await refresh();
            const model = catalog.get(body.model);
            if (!model) return Response.json({ error: { message: `Splash model is not installed: ${body.model}`, type: 'invalid_request_error' } }, { status: 404 });
            return runner.request(model, path, init);
          },
        };
      },
      async usage() {
        const status = runner.status();
        let display = t('未加载', 'not loaded');
        if (runner.lastError) display = t(`启动失败：${runner.lastError.message}`, `Startup failed: ${runner.lastError.message}`);
        else if (status.state === 'starting') display = t(`${status.model} · 启动中`, `${status.model} · starting`);
        else if (status.state === 'running') {
          display = status.active
            ? t(`${status.model} · ${status.active} 个请求进行中`, `${status.model} · ${status.active} active`)
            : `${status.model} · ${status.idleAt ? minutes(status.idleAt - Date.now()) : t('空闲（一直挂载）', 'idle (keep mounted)')}`;
        }
        if (status.queued) display += t(` · ${status.queued} 个排队`, ` · ${status.queued} queued`);
        const result = {
          plan: t('本地托管', 'Managed'),
          windows: [
            { name: t('状态', 'Status'), display, aside: true },
            { name: t('已安装', 'Installed'), display: t(`${catalog.size} 个模型`, `${catalog.size} models`), aside: true },
          ],
        };
        if (input?.magpie?.cardActions) {
          result.actions = [{ id: 'rescan', label: t('重新扫描模型', 'Rescan models') }];
          if (status.state !== 'stopped') {
            const busy = status.active + status.queued;
            result.actions.unshift({ id: 'release', label: t('释放模型', 'Release model'),
              confirm: busy
                ? t(`有 ${busy} 个请求未完成，释放会中断它们。确定释放 ${status.model}？`, `${busy} requests are unfinished and will be interrupted. Release ${status.model}?`)
                : t(`停止 ${status.model} 并释放内存？下次请求会重新启动。`, `Stop ${status.model} and free its memory? The next request starts it again.`) });
          }
        }
        return result;
      },
    },
  };
}