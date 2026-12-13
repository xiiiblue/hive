import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import clips from '../docs/影片片段.json' with { type: 'json' };

// 这些无声片段取自官网影片，手册仓库中没有副本。核对原片和片段两端，避免换片后沿用旧预览。
export async function verifyFilmClips(root) {
  const verified = new Set();
  for (const [name, { source, sourceHash, clipHash }] of Object.entries(clips)) {
    if (!/^[a-z0-9-]+\.mp4$/.test(source) ||
        !(name === 'previews/' + source || (name === 'telchina/rain.mp4' && source === 'city-as-usual.mp4'))) {
      throw new Error('影片片段与原片登记不匹配：' + name);
    }
    for (const [file, hash] of [['films/' + source, sourceHash], ['media/' + name, clipHash]]) {
      const bytes = await readFile(join(root, file));
      if (createHash('sha256').update(bytes).digest('hex') !== hash) {
        throw new Error('请核对更换后的原片和片段：' + file);
      }
    }
    verified.add('/media/' + name);
  }
  return verified;
}
