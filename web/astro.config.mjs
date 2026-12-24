// @ts-check
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

/**
 * Public origin used for canonical URLs and the sitemap. Set SITE_URL
 * explicitly, or rely on the production URL that Vercel / Netlify expose.
 * Without it the site still builds, just without canonical links or sitemap.
 */
function siteUrl() {
  if (process.env.SITE_URL) return process.env.SITE_URL;
  if (process.env.VERCEL_ENV === 'production' && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.NETLIFY && process.env.CONTEXT === 'production' && process.env.URL) {
    return process.env.URL;
  }
  return undefined;
}

const site = siteUrl();

/**
 * Lets each built page run only the inline scripts it was built with: their SHA-256
 * hashes go into a <meta> policy. Browsers apply it on top of the one in vercel.json,
 * so text that slips into a page as markup cannot run as code.
 */
const scriptPolicy = {
  name: 'script-policy',
  hooks: {
    /** @param {{ dir: URL }} o */
    'astro:build:done': async ({ dir }) => {
      const root = fileURLToPath(dir);
      for (const f of await readdir(root, { recursive: true })) {
        if (!f.endsWith('.html')) continue;
        const html = await readFile(join(root, f), 'utf8');
        const hashes = new Set();
        for (const [, attrs, code] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
          if (/\ssrc=/.test(attrs) || /type="application\/(ld\+)?json"/.test(attrs)) continue;
          hashes.add(`'sha256-${createHash('sha256').update(code).digest('base64')}'`);
        }
        const policy = `script-src 'self' ${[...hashes].join(' ')} https://checkout.razorpay.com https://cdn.razorpay.com https://connect.facebook.net; object-src 'none'; base-uri 'self'`;
        const out = html.replace(/<meta charset="utf-8"\s*\/?>/i, (m) => `${m}<meta http-equiv="Content-Security-Policy" content="${policy}">`);
        if (out === html) throw new Error(`script-policy: no <meta charset> in ${f}`);
        await writeFile(join(root, f), out);
      }
    },
  },
};

export default defineConfig({
  site,
  // e.g. BASE_PATH=/EDTECH for a GitHub Pages project site.
  base: process.env.BASE_PATH || '/',
  trailingSlash: 'always',
  // Keep whitespace between inline elements (Astro 7 defaults to 'jsx').
  compressHTML: true,
  // OUT_DIR lets a test build go elsewhere: web/dist is served live by the API container.
  outDir: process.env.OUT_DIR || './dist',
  build: { format: 'directory' },
  integrations: [...(site ? [sitemap()] : []), scriptPolicy],
  devToolbar: { enabled: false },
  // The apps run on the system's own browser engine: Safari 13 on macOS 10.15 and
  // unpatched Android 8-10 WebViews need older syntax than Vite's default.
  vite: {
    css: { transformer: 'lightningcss', lightningcss: { targets: { chrome: 60 << 16, safari: 13 << 16, firefox: 78 << 16 } } },
    build: { target: ['chrome64', 'safari13'], cssMinify: 'lightningcss' },
  },
});
