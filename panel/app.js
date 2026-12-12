(function () {
  var STRINGS = {
    zh: {
      splashRoot: 'Splash 应用目录', splashRootHint: 'Splash.app 的资源目录，默认 /Applications/Splash.app/Contents/Resources/splash。',
      modelsDir: '模型目录', modelsDirHint: '留空使用 Splash 默认安装目录；源码安装填仓库的 install/models/。',
      idle: '空闲多久后退出', startup: '启动最长等待',
      idle1: '1 分钟', idle2: '2 分钟', idle5: '5 分钟', idle10: '10 分钟（推荐）', idle15: '15 分钟', idle30: '30 分钟', idle60: '1 小时', idle0: '一直挂载（不自动释放）',
      startup3: '3 分钟', startup5: '5 分钟（推荐）', startup10: '10 分钟', startup15: '15 分钟', startup30: '30 分钟', startup60: '1 小时',
      concurrency: '最大并发请求', concurrencyDefault: '默认（4）', concurrency1: '1 个请求', concurrency2: '2 个请求', concurrency4: '4 个请求', concurrency6: '6 个请求', concurrency8: '8 个请求（最大）',
      concurrencyHint: '同时处理的请求数。越多响应越慢，但能同时服务更多客户端。最大 8。',
      args: '额外 serve 参数', argsPresets: '常用预设（点击添加）：',
      presetMemory: '最大内存 28G', presetMemory16: '最大内存 16G', presetKV: 'KV 缓存 int8', presetState: '状态格式 fp32', presetDecode: '解码共享 0.5',
      argsHint: '每行一个参数，例如 --max-memory=28G。不要填模型、端口、上下文等插件管理的参数。',
      save: '保存', saving: '保存中…',
      saved: '已保存。如果没有生效，关闭再开启插件。',
      failed: '保存失败：',
      'error.positive': '需要大于 0 的数字。',
      'error.range': '需要 1-8 之间的整数。',
      'error.line': '每行只写一个参数；带值的参数写成 --name=value。', 'error.reserved': '由插件管理，不能填写：',
      unavailable: '当前 Magpie 版本不支持插件设置面板。',
    },
    en: {
      splashRoot: 'Splash app directory', splashRootHint: 'The Splash.app resources directory, defaults to /Applications/Splash.app/Contents/Resources/splash.',
      modelsDir: 'Models directory', modelsDirHint: 'Leave empty for Splash’s default install directory. For source installs use the repository’s install/models/.',
      idle: 'Stop after idle', startup: 'Startup timeout',
      idle1: '1 minute', idle2: '2 minutes', idle5: '5 minutes', idle10: '10 minutes (recommended)', idle15: '15 minutes', idle30: '30 minutes', idle60: '1 hour', idle0: 'Keep mounted (never release)',
      startup3: '3 minutes', startup5: '5 minutes (recommended)', startup10: '10 minutes', startup15: '15 minutes', startup30: '30 minutes', startup60: '1 hour',
      concurrency: 'Max concurrent requests', concurrencyDefault: 'Default (4)', concurrency1: '1 request', concurrency2: '2 requests', concurrency4: '4 requests', concurrency6: '6 requests', concurrency8: '8 requests (max)',
      concurrencyHint: 'Requests processed at once. More means slower per-request but more clients served together. Max 8.',
      args: 'Extra serve arguments', argsPresets: 'Common presets (click to add):',
      presetMemory: 'Max memory 28G', presetMemory16: 'Max memory 16G', presetKV: 'KV cache int8', presetState: 'State format fp32', presetDecode: 'Decode share 0.5',
      argsHint: 'One argument per line, e.g. --max-memory=28G. Do not set model, port, context or other options the plugin manages.',
      save: 'Save', saving: 'Saving…',
      saved: 'Saved. If it does not take effect, turn the plugin off and on.',
      failed: 'Save failed: ',
      'error.positive': 'Enter a number greater than 0.',
      'error.range': 'Enter an integer between 1 and 8.',
      'error.line': 'One argument per line; write options with values as --name=value.', 'error.reserved': 'Managed by the plugin: ',
      unavailable: 'This Magpie version does not support plugin settings panels.',
    },
  };
  var form = document.getElementById('form');
  var status = document.getElementById('status');
  var strings = STRINGS.en;
  var current = {};

  function localize(lang) {
    strings = /^zh/i.test(lang || '') ? STRINGS.zh : STRINGS.en;
    document.querySelectorAll('[data-t]').forEach(function (el) { el.textContent = strings[el.getAttribute('data-t')]; });
  }

  function fill(options) {
    var values = SplashOptions.toForm(options);
    Object.keys(values).forEach(function (key) {
      var el = form.elements[key];
      if (!el) return;
      // For select elements, only set value if it's not empty (keep default selected)
      if (el.tagName === 'SELECT' && !values[key]) {
        // Don't change the value, keep the default selected option
        return;
      }
      el.value = values[key];
    });
  }

  function read() {
    var values = {};
    ['modelsDir', 'splashRoot', 'args', 'idleMinutes', 'startupMinutes', 'concurrency'].forEach(function (key) {
      values[key] = form.elements[key].value;
    });
    return values;
  }

  function showErrors(errors) {
    document.querySelectorAll('.field').forEach(function (field) {
      field.classList.remove('invalid');
      var old = field.querySelector('small.error');
      if (old) old.remove();
      var code = errors[field.getAttribute('data-field')];
      if (!code) return;
      field.classList.add('invalid');
      var note = document.createElement('small');
      note.className = 'error';
      note.textContent = code.indexOf('reserved:') === 0 ? strings['error.reserved'] + code.slice(9) : strings['error.' + code];
      field.appendChild(note);
    });
    var first = document.querySelector('.field.invalid input, .field.invalid textarea');
    if (first) first.focus();
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    var result = SplashOptions.fromForm(read(), current);
    showErrors(result.errors || {});
    if (result.errors) { status.textContent = ''; return; }
    var button = form.querySelector('button[type=submit]');
    button.disabled = true;
    status.textContent = strings.saving;
    Promise.resolve(magpie.options.set(result.options)).then(function (saved) {
      current = saved || result.options;
      status.textContent = strings.saved;
    }, function (error) {
      status.textContent = strings.failed + (error && error.message || error);
    }).then(function () {
      // options.set accepts one call per second.
      setTimeout(function () { button.disabled = false; }, 1000);
    });
  });

  // Handle preset button clicks
  document.querySelectorAll('.preset').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var arg = btn.getAttribute('data-arg');
      var textarea = document.getElementById('args');
      var current = textarea.value.trim();
      if (current) {
        textarea.value = current + '\n' + arg;
      } else {
        textarea.value = arg;
      }
      textarea.focus();
    });
  });

  function fail(message) {
    var el = document.getElementById('error');
    el.textContent = message;
    el.hidden = false;
  }

  if (typeof magpie === 'undefined' || !magpie.options) { localize(navigator.language); fail(strings.unavailable); return; }
  magpie.ready.then(function (theme) {
    localize((theme && theme.lang) || (magpie.theme && magpie.theme.lang) || navigator.language);
    return magpie.options.get();
  }).then(function (options) {
    current = options || {};
    fill(current);
    form.hidden = false;
  }).catch(function (error) { fail(String(error && error.message || error)); });
  if (typeof magpie.onTheme === 'function') magpie.onTheme(function (theme) { if (theme && theme.lang) localize(theme.lang); });
})();