# Changelog

## 0.2.8

- Remove concurrency dropdown from settings panel (Magpie's provider card already has its own concurrency control)
- Remove `concurrency` option validation and `--max-concurrent-requests` passthrough
- Remove `--max-concurrent-requests` from reserved args list
- Bump version to 0.2.8

## 0.2.7

- Add concurrency dropdown (1-8 requests) to settings panel, mapping to `--max-concurrent-requests`
- Add `concurrency` option validation in `index.mjs` (integer 1-8)
- Pass `--max-concurrent-requests` to `server.server` when concurrency is set
- Add `--max-concurrent-requests` to reserved args list (prevents duplicate)
- Add `maxConcurrency: 4` to `package.json` magpie manifest (Magpie gateway-side limit)
- Bump version to 0.2.7

## 0.2.6

- Remove dead `external` mode code from `lifecycle.mjs` (leftover from the removed external-service mode)
- Centralize the nominal provider API base as `NOMINAL_BASE` in `index.mjs` (managed mode uses dynamic ports, so this value only satisfies the config schema)
- Remove unused `getAuth` parameter from `ModelRunner`
- Unify default timeouts: idle 10 minutes, startup 5 minutes (matching the settings panel defaults)
- `discovery.mjs`: fall back to `target/config.json` when reading the context window, so models without a root-level `config.json` still report their real window instead of the 1M default
- Settings panel: localize dropdown options and preset buttons via `data-t` attributes instead of hardcoded if/else mappings
- Bump version to 0.2.6

## 0.2.5

- Idle timeout default changed to 10 minutes; added "Keep mounted (never release)" option (idleMs = -1)
- Startup timeout default changed to 5 minutes; added 3-minute option
- Usage card shows "idle (keep mounted)" when the model is resident with no idle release scheduled
- Bump version to 0.2.4

## 0.2.3

- Fix select dropdowns showing empty: preserve default selected option when no value set

## 0.2.2

- Fix panel presets and dropdowns: add default text, localizable options

## 0.2.1

- Bump version

## 0.2.0

- Fix race condition in `ModelRunner.drain()` that could crash when runtime options were undefined
- Fix `Splash.stop()` to properly handle process group cleanup and orphaned processes
- Add try-catch around `JSON.parse` in fetch handler to return friendly 400 errors for invalid JSON
- Improve `discovery.mjs` error messages for broken symlinks and missing model files
- Use actual `reasoning.thinks` value from model.json instead of hardcoding `reasoning: true`
- Use actual `reasoning.efforts` from model.json for variants, with better fallback list
- Add error state display in usage card when Splash startup fails
- Add `.gitignore` for node_modules, logs, and .DS_Store
- Add `repository` field to package.json
- Bump version to 0.2.0

## 0.1.0

- Initial release for Splash 1.8.0+ GUI app
- Managed mode only: auto-discover local models from `.resolved/*/model.json`
- Spawn `server.server` via app's bundled Python instead of splash CLI
- Synthesize `local/<folder>` model IDs matching Splash app behavior
- Remove external mode, context overrides, and supervisor process
- Remove `--max-context` to let Splash use model defaults
- Update settings panel: remove mode switch, baseURL, context, model fields
- Use Splash app icon from bundle