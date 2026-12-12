import { readdir, readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve, basename } from 'node:path';

export const defaultModelsDir = join(homedir(), 'Library/Application Support/Splash/models');

// Splash 1.8+ stores prepared models under models/.resolved/<sha>/, each an
// assembly directory with a model.json. Local models carry the target's
// absolute path as their record model, so the API ID is synthesized as
// local/<target folder name>, matching what the Splash app reports.
export async function discoverModels(directory = defaultModelsDir) {
  const root = resolve(directory.replace(/^~(?=\/|$)/, homedir()));
  const resolved = join(root, '.resolved');
  let groups;
  try { groups = await readdir(resolved, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const found = new Map();
  for (const entry of groups.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const assembly = join(resolved, entry.name);
    try {
      const record = JSON.parse(await readFile(join(assembly, 'model.json'), 'utf8'));
      if (record.version !== 1 || typeof record.model !== 'string' || !record.model) continue;
      if (!['mlx-affine', 'gguf'].includes(record.target_format)) continue;
      const target = record.sources?.target?.repo;
      const id = typeof target === 'string' && target.startsWith('/')
        ? `local/${basename(target)}`
        : record.model;
      if (!id || found.has(id)) continue;
      // A prepared assembly always links its target weights and draft config.
      const files = Object.entries(record.files ?? {});
      if (!files.some(([name]) => /^target\/.*\.(safetensors|gguf)$/.test(name))) continue;
      if (!files.some(([name]) => name === 'draft/config.json')) continue;
      for (const [name, file] of files) {
        if (typeof file?.path !== 'string') throw new Error('Invalid assembly record');
        if (!file.path.startsWith('/') && !file.path.startsWith('~')) throw new Error('Invalid assembly path');
        // Verify the files the server actually loads exist; skip the rest.
        if (/^target\/.*\.(safetensors|gguf)$/.test(name) || name === 'draft/config.json') {
          const path = file.path.replace(/^~(?=\/|$)/, homedir());
          try {
            const info = await stat(path);
            if (!info.isFile()) throw new Error('Missing model file');
          } catch (error) {
            if (error.code === 'ENOENT') throw new Error(`Model file missing or symlink broken: ${name}`);
            throw error;
          }
        }
      }
      // The context window lives in the assembly's config.json; some layouts
      // keep it under target/ instead, so fall back there before giving up.
      let context;
      for (const configPath of [join(assembly, 'config.json'), join(assembly, 'target', 'config.json')]) {
        try {
          const config = JSON.parse(await readFile(configPath, 'utf8'));
          context = config.text_config?.max_position_embeddings ?? config.max_position_embeddings;
          if (Number.isInteger(context)) break;
        } catch {}
      }
      found.set(id, {
        id,
        root: assembly,
        vision: record.vision_format !== 'none',
        context: Number.isInteger(context) ? context : undefined,
        reasoning: record.reasoning,
      });
    } catch (error) {
      console.error(`Splash: skipping ${assembly}: ${error.message}`);
    }
  }
  return [...found.values()].sort((a, b) => a.id.localeCompare(b.id));
}