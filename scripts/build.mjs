// Copies the static site into dist/ and injects Open Graph / Twitter tags (from config.json) into dist/index.html.
// Usage: node scripts/build.mjs [baseUrl]   e.g. https://owner.github.io/repo/
// On Cloudflare Pages the base URL is read from CF_PAGES_URL.
import { localized, allTexts } from '../src/messages.js';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';

const baseUrl = ((process.argv[2] || process.env.CF_PAGES_URL || '')).replace(/\/?$/, '/').replace(/^\/$/, '');
const config = JSON.parse(readFileSync('config.json', 'utf8'));
const brand = config.brand || {};

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
for (const f of ['index.html', 'provider.html', 'setup.html', 'demo.html', 'config.json']) cpSync(f, `dist/${f}`);
for (const d of ['assets', 'src']) cpSync(d, `dist/${d}`, { recursive: true });

// A logo uploaded on the setup page is embedded in config.json as a data URL. Link previews and favicons
// need a real file, so write it out next to the site and use that path.
let logoPath = brand.logo || '';
const dataUrl = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(logoPath);
if (dataUrl) {
  const ext = dataUrl[1] === 'jpeg' ? 'jpg' : dataUrl[1];
  logoPath = `assets/brand-logo.${ext}`;
  writeFileSync(`dist/${logoPath}`, Buffer.from(dataUrl[2], 'base64'));
}

const defaultLang = config.locale?.defaultLanguage || 'en';
// Link previews and the browser tab are not language-aware, so show every language, default first.
const title = allTexts(brand.title, defaultLang).join(' | ') || 'Book an appointment';
const blurb = localized(brand.description, defaultLang) || localized(brand.tagline, defaultLang);

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const abs = (p) => (p && baseUrl ? new URL(p, baseUrl).href : '');
const image = brand.thumbnail || logoPath || '';
if (!brand.thumbnail && logoPath.endsWith('.svg')) {
  console.warn('Note: link previews (WhatsApp) ignore SVG. Set brand.thumbnail to a PNG or JPG for a preview image.');
}
const tags = [
  ['og:type', 'website'],
  ['og:title', title],
  ['og:description', blurb],
  ['og:url', baseUrl],
  ['og:image', abs(image)],
].filter(([, v]) => v);
const meta = [
  blurb ? `<meta name="description" content="${esc(blurb)}">` : '',
  ...tags.map(([k, v]) => `<meta property="${k}" content="${esc(v)}">`),
  `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">`,
  logoPath && existsSync(`dist/${logoPath}`) ? `<link rel="icon" href="${esc(logoPath)}">` : '',
].filter(Boolean).join('\n  ');

// One id for the HTML and the scripts, so a stale cached page can tell it is out of date (see ensureFresh).
const buildId = (process.env.GITHUB_SHA || process.env.CF_PAGES_COMMIT_SHA || Date.now().toString(36)).slice(0, 12);
writeFileSync('dist/src/build-id.js', `export const BUILD_ID = '${buildId}';\n`);
for (const f of ['index.html', 'provider.html', 'setup.html', 'demo.html']) {
  const p = `dist/${f}`;
  writeFileSync(p, readFileSync(p, 'utf8').replace('<meta name="build" content="dev">', `<meta name="build" content="${buildId}">`));
}

let html = readFileSync('dist/index.html', 'utf8');
html = html.replace(/<title>.*?<\/title>/, `<title>${esc(title)}</title>`);
html = html.replace('<!--og-->', meta);
writeFileSync('dist/index.html', html);
console.log(`Built dist/ (build ${buildId}, ${tags.length} OG tags, base ${baseUrl || 'n/a'})`);
