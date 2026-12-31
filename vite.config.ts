import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Writes sw.js with the list of built files, so the page itself opens without a connection. */
function offlinePage(): Plugin {
  return {
    name: 'offline-page',
    apply: 'build',
    async generateBundle(_, bundle) {
      const { readFile } = await import('node:fs/promises');
      const needed = Object.keys(bundle).filter((name) => /\.(js|css)$|-latin-wght.*\.woff2$/.test(name));
      const files = ['/', '/favicon.svg', ...needed.map((name) => `/${name}`)];
      const version = files.join().split('').reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7).toString(36);
      const source = await readFile('web/sw.js', 'utf8');
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: source.replace('__FILES__', JSON.stringify(files)).replace('__VERSION__', version),
      });
    },
  };
}

export default defineConfig(({ mode }) =>
  mode === 'server'
    ? {
        publicDir: false,
        build: {
          emptyOutDir: false,
          lib: { entry: 'server/index.ts', formats: ['es'], fileName: () => '_worker.js' },
        },
      }
    : { plugins: [react(), offlinePage()], test: { include: ['tests/unit/**/*.test.ts'] } },
);
