import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import type { ProxyOptions } from 'vite';
import { defineConfig } from 'vite-plus';
import { SHORT_CODE_URL_REGEX_SOURCE } from './src/lib/reserved-paths.ts';

// Override to point the dev proxy at an Elysia instance on another port.
const SERVER_URL = process.env.API_PROXY_TARGET ?? 'http://localhost:3000';

const toServer: ProxyOptions = { target: SERVER_URL, changeOrigin: false };

export default defineConfig({
  fmt: {
    singleQuote: true,
    printWidth: 100,
    ignorePatterns: [
      'src/components/ui/**',
      'src/db/drizzle/**',
      'src/routeTree.gen.ts',
      'bun.lock',
    ],
    overrides: [{ files: ['*.css', '*.yml', '*.yaml'], options: { singleQuote: false } }],
  },
  lint: {
    plugins: ['react', 'typescript', 'oxc'],
    ignorePatterns: ['src/components/ui/**'],
    options: { typeAware: true, typeCheck: true },
    rules: { 'react/rules-of-hooks': 'error' },
    // Bun's `expect(...).rejects` is typed as void, but it must still be awaited.
    overrides: [{ files: ['tests/**'], rules: { 'typescript/await-thenable': 'off' } }],
  },
  plugins: [
    // Must run before the React plugin so route files are code-split first.
    tanstackRouter({
      target: 'react',
      routesDirectory: './src/routes',
      generatedRouteTree: './src/routeTree.gen.ts',
      autoCodeSplitting: true,
    }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      // Regex keys (leading ^) so /apiary or /healthy are not swallowed by a prefix match.
      '^/api(?:[/?]|$)': toServer,
      '^/health(?:\\?.*)?$': toServer,
      // Single-segment short-code paths go to Elysia for the redirect; reserved segments stay on
      // Vite so SPA routes like /login keep working.
      [SHORT_CODE_URL_REGEX_SOURCE]: toServer,
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
