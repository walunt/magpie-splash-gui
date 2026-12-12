import { Splash } from './lifecycle.mjs';
import { discoverModels, defaultModelsDir } from './discovery.mjs';
import { ModelRunner } from './models.mjs';

const locale = process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || Intl.DateTimeFormat().resolvedOptions().locale || '';
const t = /^zh/i.test(locale) ? zh => zh : (_zh, en) => en;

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
  for (const key of ['idleMs', 'startupMs']) {
    if (options[key] !== undefined && (!Number.isFinite(options[key]) || options[key] <= 0)) throw new Error(`Splash ${key} must be positive`);
  }
  const splashRoot = options.splashRoot || '/Applications/Splash.app/Contents/Resources/splash';
  const runner = new ModelRunner({ ...options, splashRoot });
  let catalog = new Map();
  let scanning;

  async function scan() {
    const installed = await discoverModels(options.modelsDir || defaultModelsDir);
    catalog = new Map(installed.map(model => [model.id, { ...model,
      name: model.id, reasoning: true, tool_call: true,
      modalities: { input: model.vision ? ['text', 'image'] : ['text'], output: ['text'] },
      limit: { context: model.context ?? 1048576, output: Math.min(32768, Math.floor((model.context ?? 1048576) / 4)) },
      variants: Object.fromEntries((model.reasoning?.efforts?.length ? model.reasoning.efforts : ['none', 'low', 'medium', 'high', 'xhigh']).map(effort => [effort, { reasoningEffort: effort }])),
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
      cfg.provider.splash ??= { name: 'Splash', npm: '@ai-sdk/openai-compatible', api: 'http://127.0.0.1:8000/v1', models: await refresh() };
    },
    provider: {
      id: 'splash',
      async models() {
        const models = await refresh();
        return Object.fromEntries(Object.entries(models).map(([id, model]) => [id, {
          ...model, api: { id, url: 'http://127.0.0.1:8000/v1', npm: '@ai-sdk/openai-compatible' },
          capabilities: { reasoning: true, toolcall: true, attachment: model.modalities.input.includes('image'), input: { text: true, image: model.modalities.input.includes('image') }, output: { text: true } },
          cost: { input: 0, output: 0, cache: { read: 0, write: 0 } },
        }]));
      },
    },
    auth: {
      provider: 'splash',
      icon: 'https://avatars.githubusercontent.com/u/282140180',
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
          baseURL: 'http://127.0.0.1:8000/v1',
          async fetch(request, init = {}) {
            const url = new URL(typeof request === 'string' || request instanceof URL ? request : request.url);
            const root = new URL('http://127.0.0.1:8000/v1');
            if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname.replace(/\/$/, '') + '/')) throw new Error('Unexpected Splash request URL');
            const path = url.pathname.slice(root.pathname.replace(/\/$/, '').length) + url.search;
            if (path === '/models' && (!init.method || init.method === 'GET')) {
              await refresh();
              return Response.json({ object: 'list', data: [...catalog.keys()].map(id => ({ id, object: 'model', owned_by: 'splash' })) });
            }
            const body = JSON.parse(typeof init.body === 'string' ? init.body : new TextDecoder().decode(init.body));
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
        if (status.state === 'starting') display = t(`${status.model} · 启动中`, `${status.model} · starting`);
        else if (status.state === 'running') {
          display = status.active
            ? t(`${status.model} · ${status.active} 个请求进行中`, `${status.model} · ${status.active} active`)
            : `${status.model} · ${status.idleAt ? minutes(status.idleAt - Date.now()) : t('空闲', 'idle')}`;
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