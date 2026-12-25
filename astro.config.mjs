import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://uroref.com',
  redirects: {
    '/connect': '/nity/',
    '/ecosystem': '/showcase/',
    '/try': '/app/',
  },
  integrations: [mdx(), sitemap({
    // The homepage and /about/ are static files in public/, so the integration cannot find them itself.
    customPages: ['https://uroref.com/', 'https://uroref.com/about/'],
    filter: (page) => !page.includes('/contiregistry') && !page.includes('/echolaser') && !page.includes('/perovialregistry') && !page.includes('/gender-surgery'),
  })],
  vite: {
    plugins: [tailwindcss()],
  },
});
