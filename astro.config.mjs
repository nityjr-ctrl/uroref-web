import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://uroref.com',
  redirects: {
    '/connect': '/nity',
    '/ecosystem': '/showcase',
    '/try': '/app',
  },
  integrations: [mdx(), sitemap({ filter: (page) => !page.includes('/contiregistry') && !page.includes('/echolaser') && !page.includes('/bsmgirftapp') && !page.includes('/perovialregistry') && !page.includes('/aau2026') && !page.includes('/gender-surgery') })],
  vite: {
    plugins: [tailwindcss()],
  },
});
