// Pure conversion between plugin options and form values. Classic script: shared by the panel and the tests.
(function (root) {
  var RESERVED = ['--model', '--host', '--port', '--max-context', '--idle-release', '--api-key',
    '--model-dir', '--draft-model', '--mmproj', '--offline', '--language-only', '--no-webui',
    '--binary', '--serve-record', '--max-concurrent-requests'];

  function text(value) { return value === undefined || value === null ? '' : String(value); }

  function toForm(options) {
    options = options || {};
    return {
      modelsDir: text(options.modelsDir),
      splashRoot: text(options.splashRoot),
      args: Array.isArray(options.args) ? options.args.join('\n') : '',
      idleMinutes: typeof options.idleMs === 'number' ? String(options.idleMs < 0 ? 0 : options.idleMs / 60000) : '',
      startupMinutes: typeof options.startupMs === 'number' ? String(options.startupMs / 60000) : '',
      concurrency: typeof options.concurrency === 'number' ? String(options.concurrency) : '',
    };
  }

  // Returns { options } on success or { errors: { field: code } }. Cleared fields become null.
  function fromForm(form, current) {
    var errors = {};
    var next = Object.assign({}, current || {});
    function set(key, value) { next[key] = value === '' || value === undefined ? null : value; }

    // idleMinutes: 0 means "keep mounted" (idleMs = -1, never release).
    var idle = form.idleMinutes.trim();
    if (idle === '0') set('idleMs', -1);
    else {
      var idleNumber = Number(idle);
      if (idle && !(isFinite(idleNumber) && idleNumber > 0)) errors.idleMinutes = 'positive';
      set('idleMs', idle ? Math.round(idleNumber * 60000) : '');
    }

    var startup = form.startupMinutes.trim();
    var startupNumber = Number(startup);
    if (startup && !(isFinite(startupNumber) && startupNumber > 0)) errors.startupMinutes = 'positive';
    set('startupMs', startup ? Math.round(startupNumber * 60000) : '');

    // concurrency: 1-8, empty means Splash default (4).
    var concurrency = form.concurrency.trim();
    var concurrencyNumber = Number(concurrency);
    if (concurrency && !(isFinite(concurrencyNumber) && concurrencyNumber >= 1 && concurrencyNumber <= 8)) errors.concurrency = 'range';
    set('concurrency', concurrency ? concurrencyNumber : '');

    set('modelsDir', form.modelsDir.trim());
    set('splashRoot', form.splashRoot.trim());
    var args = form.args.split('\n').map(function (line) { return line.trim(); }).filter(Boolean);
    for (var i = 0; i < args.length; i++) {
      var flag = args[i].split('=')[0];
      if (RESERVED.indexOf(flag) >= 0) { errors.args = 'reserved:' + flag; break; }
      if (args[i].charAt(0) === '-' && /\s/.test(args[i])) { errors.args = 'line'; break; }
    }
    set('args', args.length ? args : '');

    return Object.keys(errors).length ? { errors: errors } : { options: next };
  }

  root.SplashOptions = { toForm: toForm, fromForm: fromForm, RESERVED: RESERVED };
})(typeof window !== 'undefined' ? window : globalThis);