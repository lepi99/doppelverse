const PAIR_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function truncate(value, max) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function pairIdFromPath(path) {
  const match = String(path || "").match(/^\/pair\/([^/]+)\/?$/);
  if (!match) return null;
  try {
    const id = decodeURIComponent(match[1]);
    return PAIR_ID_PATTERN.test(id) ? id : null;
  } catch {
    return null;
  }
}

function pairTitle(pair) {
  const name = pair.matchType === "user_suggested"
    ? `${pair.celebrityName} vs. ${pair.candidateName || "Candidate"}`
    : pair.celebrityName;
  return `${truncate(name || "Doppel", 120)} | Doppelverse`;
}

// Prefer the stitched side-by-side OG image when present; only absolute https URLs are useful to crawlers.
function pairImage(pair) {
  return [pair.ogImageUrl, pair.userImageUrl, pair.famousImageUrl].find((url) => /^https:\/\//.test(url || "")) || null;
}

function buildMetaTags(pair, canonicalUrl) {
  const title = pairTitle(pair);
  const description = truncate(pair.analysis, 200) || "See this look-alike match on Doppelverse.";
  const image = pairImage(pair);
  const isSideBySideOg = Boolean(image && image === pair.ogImageUrl);
  const tags = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}">`,
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="Doppelverse">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta property="og:description" content="${escapeHtml(description)}">`,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}">`,
    `<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}">`,
    `<meta name="twitter:title" content="${escapeHtml(title)}">`,
    `<meta name="twitter:description" content="${escapeHtml(description)}">`,
  ];
  if (image) {
    tags.push(
      `<meta property="og:image" content="${escapeHtml(image)}">`,
      ...(isSideBySideOg
        ? [
          `<meta property="og:image:width" content="1200">`,
          `<meta property="og:image:height" content="630">`,
        ]
        : []),
      `<meta name="twitter:image" content="${escapeHtml(image)}">`,
    );
  }
  return tags.join("");
}

// Removes the shell's default head metadata so per-page tags are not duplicated.
function stripDefaultMeta(html) {
  return html
    .replace(/<title[^>]*>[\s\S]*?<\/title>/gi, "")
    .replace(/<link[^>]+rel=["']canonical["'][^>]*>/gi, "")
    .replace(/<meta[^>]+(?:name|property)=["'](?:description|og:[^"']*|twitter:[^"']*|robots)["'][^>]*>/gi, "");
}

function renderPairHtml(shellHtml, pair, siteUrl, pairId) {
  const canonicalUrl = `${siteUrl.replace(/\/+$/, "")}/pair/${encodeURIComponent(pairId)}`;
  return stripDefaultMeta(shellHtml).replace(/<\/head>/i, `${buildMetaTags(pair, canonicalUrl)}</head>`);
}

function renderNotFoundHtml(shellHtml) {
  return stripDefaultMeta(shellHtml).replace(
    /<\/head>/i,
    `<title>Doppel not found | Doppelverse</title><meta name="robots" content="noindex"></head>`,
  );
}

module.exports = { PAIR_ID_PATTERN, escapeHtml, pairIdFromPath, renderPairHtml, renderNotFoundHtml };
