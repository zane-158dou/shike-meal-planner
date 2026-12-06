import { readdir, readFile } from 'node:fs/promises';
import { isBuiltin } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, normalizePath, type Plugin } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));
const project = resolve(root, '..');
const publicAssets = resolve(project, 'public');

function staticAssets(): Plugin {
  return {
    name: 'weavefox-public-assets',
    async generateBundle() {
      // Explicit browser asset allowlist. The full site's root-scoped offline
      // worker and offline HTML must never be published with this preview.
      for (const fileName of ['favicon.svg', 'editorial-kitchen.webp', 'google-maps-attribution.svg']) {
        this.emitFile({ type: 'asset', fileName, source: await readFile(resolve(publicAssets, fileName)) });
      }
      const recipes = await readdir(resolve(publicAssets, 'recipe-images'), { withFileTypes: true });
      for (const entry of recipes) {
        if (!entry.isFile() || !entry.name.endsWith('.webp')) continue;
        const fileName = `recipe-images/${entry.name}`;
        this.emitFile({ type: 'asset', fileName, source: await readFile(resolve(publicAssets, fileName)) });
      }
      // The original informational pages link back to the site's root.
      for (const [fileName, localBackLink] of [['map-privacy.html', './#map'], ['recipe-images/credits.html', '../#recipes']]) {
        const html = await readFile(resolve(publicAssets, fileName), 'utf8');
        this.emitFile({ type: 'asset', fileName, source: html.replace(/href="\/#(?:map|recipes)"/, `href="${localBackLink}"`) });
      }
    },
    transformIndexHtml: {
      order: 'post',
      handler: () => [{ tag: 'link', attrs: { rel: 'icon', href: './favicon.svg' }, injectTo: 'head' }],
    },
  };
}

function browserOnly(): Plugin {
  const projectPrefix = `${normalizePath(project)}/`;
  return {
    name: 'weavefox-browser-only',
    enforce: 'pre',
    resolveId(id) {
      if (isBuiltin(id) || /^(?:node:|cloudflare:|server-only$|next(?:\/|$))/.test(id)) {
        this.error(`WeaveFox cannot import the server/framework module ${id}.`);
      }
    },
    generateBundle() {
      for (const id of this.getModuleIds()) {
        if (!id.startsWith(projectPrefix)) continue;
        const path = id.slice(projectPrefix.length);
        if (/^(?:app\/api\/|worker\/|scripts\/|node_modules\/next\/|\.env(?:\.|$))/.test(path) ||
            /^lib\/(?:server-helpers|auth-http|auth-session|cloud-boundary|authorization-boundary|food-database|[^/]+-store)\.[cm]?[jt]s/.test(path)) {
          this.error(`WeaveFox cannot bundle ${path}.`);
        }
      }
    },
  };
}

export default defineConfig({
  root,
  base: './',
  envDir: false,
  envPrefix: [],
  publicDir: false,
  css: { postcss: project },
  plugins: [browserOnly(), react(), staticAssets()],
  define: {
    'import.meta.env.SHIKE_WEAVEFOX': 'true',
  },
  resolve: {
    alias: [
      { find: /^next\/image$/, replacement: resolve(root, 'shims/next-image.tsx') },
      { find: /^next\/navigation$/, replacement: resolve(root, 'shims/next-navigation.ts') },
      { find: '@', replacement: project },
    ],
  },
  build: {
    outDir: resolve(project, 'dist/weavefox'),
    emptyOutDir: true,
    sourcemap: false,
    reportCompressedSize: false,
  },
});
