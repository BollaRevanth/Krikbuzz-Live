import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

const backend = process.env.KRIKBUZZ_BACKEND || 'http://localhost:3000';

export default defineConfig({
  plugins: [tailwindcss(), {
    name: 'krikbuzz-offline-build',
    apply: 'build',
    async writeBundle({ dir }) {
      const workerPath = resolve(dir, 'sw.js');
      const [html, worker] = await Promise.all([
        readFile(resolve(dir, 'index.html')),
        readFile(workerPath, 'utf8'),
      ]);
      const version = createHash('sha256').update(html).update(worker).digest('hex').slice(0, 12);
      await writeFile(workerPath, worker.replace('__BUILD_VERSION__', version));
    },
  }],
  server: { proxy: { '/api': backend, '/ws': { target: backend, ws: true } } },
});
