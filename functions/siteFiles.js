const { PAIR_ID_PATTERN, escapeHtml } = require("./pageMeta");

// Public views only; /admin/* is intentionally left out.
const STATIC_PATHS = ["/", "/browse", "/create", "/suggest"];
const HIDDEN_STATUSES = new Set(["rejected", "removed", "hidden"]);
// The sitemap protocol allows at most 50,000 URLs per file.
const MAX_URLS = 50000;

function isHiddenPair(data) {
  return HIDDEN_STATUSES.has(data?.moderation?.status);
}

function isListablePair(id, data) {
  return PAIR_ID_PATTERN.test(id) && !isHiddenPair(data);
}

function lastModified(timestamp) {
  const date = new Date(timestamp);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : null;
}

/**
 * @param {string} siteUrl public origin, e.g. https://doppelverse.web.app
 * @param {Array<{id: string, timestamp?: number}>} pairs
 */
function renderSitemap(siteUrl, pairs) {
  const origin = siteUrl.replace(/\/+$/, "");
  const entries = STATIC_PATHS.map((path) => ({ loc: `${origin}${path === "/" ? "/" : path}` }));
  for (const pair of pairs) {
    if (entries.length >= MAX_URLS) break;
    entries.push({
      loc: `${origin}/pair/${encodeURIComponent(pair.id)}`,
      lastmod: lastModified(pair.timestamp),
    });
  }
  const urls = entries.map(({ loc, lastmod }) =>
    `<url><loc>${escapeHtml(loc)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n`
    + `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join("")}</urlset>\n`;
}

function renderRobots(siteUrl) {
  return [
    "User-agent: *",
    "Allow: /",
    "Disallow: /admin/",
    `Sitemap: ${siteUrl.replace(/\/+$/, "")}/sitemap.xml`,
    "",
  ].join("\n");
}

module.exports = { STATIC_PATHS, MAX_URLS, isHiddenPair, isListablePair, renderSitemap, renderRobots };
