// @ts-check
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://webmeter.pl',
  trailingSlash: 'never',
  build: { inlineStylesheets: 'auto', format: 'file' },
  // CSP ma script-src 'self': nic nie inline'ujemy jako skrypt.
  vite: { build: { assetsInlineLimit: 0 } },
});
