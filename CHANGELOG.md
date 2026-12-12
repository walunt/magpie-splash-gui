# Changelog

## 0.2.4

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