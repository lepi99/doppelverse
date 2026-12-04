// Writes public/robots.txt before `next build`. It has to be a static file (Cloud Functions
// cannot serve /robots.txt), and the Sitemap line needs the site's public origin.
import { mkdirSync, writeFileSync } from 'node:fs';
import siteFiles from '../functions/siteFiles.js';

const siteUrl = process.env.SITE_URL || 'https://doppelverse.web.app';

mkdirSync('public', { recursive: true });
writeFileSync('public/robots.txt', siteFiles.renderRobots(siteUrl));
console.log(`Wrote public/robots.txt (sitemap origin: ${siteUrl})`);
