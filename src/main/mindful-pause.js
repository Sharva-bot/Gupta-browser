// Mindful Pause policy (pure, unit-tested; no Electron here).
//
// A device-local settings list of hostnames gates site opens: navigating to
// one first shows a 10-second breathing surface with two buttons — continue
// to the site, or redirect (Settings supplies the redirect target). Host
// matching shares the adblock-exception normalization: lowercased, no www.
// prefix, and an exact-host match, so only sites the user listed are ever
// gated — a page can never add itself to the list.

/** Lowercased registrable host, www. stripped; null for non-http(s) URLs or
 * unparseable input. Chrome and internal pages read normally here: the
 * callers only consult the user's own site list with the result. */
function hostForUrl(url) {
  if (typeof url !== 'string') return null;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  return parsed.hostname.toLowerCase().replace(/^www\./, '') || null;
}

/** Same projection the settings sanitizer applies; also used to build the
 * readable site list from raw renderer/from-user text. */
function normalizeSiteList(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  for (const entry of value) {
    if (typeof entry !== 'string') continue;
    const host = hostForUrl(entry.includes('://') ? entry : `https://${entry}`);
    if (host && !out.includes(host)) out.push(host);
  }
  return out;
}

/**
 * The whole open-gate decision.
 * @param {{mindfulPauseEnabled?: boolean, mindfulPauseSites?: unknown, mindfulPauseRedirectUrl?: string}} settings
 *   the plain settings record (device-local keys; never synced).
 * @param {string} url the target URL of the navigation being considered.
 * @returns {{gated: boolean, host: string|null, redirectUrl: string}}
 *   gated=false for every human input that is not a listed site; redirectUrl
 *   is the sanitized https target ('' when unset/invalid).
 */
function gateDecision(settings, url) {
  const host = hostForUrl(url);
  const redirectUrl = typeof settings.mindfulPauseRedirectUrl === 'string'
    && settings.mindfulPauseRedirectUrl.startsWith('https://')
    ? settings.mindfulPauseRedirectUrl
    : '';
  if (!settings.mindfulPauseEnabled || !host || !Array.isArray(settings.mindfulPauseSites)) {
    return { gated: false, host, redirectUrl };
  }
  const gated = settings.mindfulPauseSites.includes(host);
  return { gated, host, redirectUrl };
}

const CONTINUE_GRACE_MS = 15000;

function createContinueGrant(host, now = Date.now()) {
  if (typeof host !== 'string' || !host) return null;
  return { host, until: now + CONTINUE_GRACE_MS };
}

function isRedirectBypassed(grant, url, now = Date.now()) {
  if (!grant || typeof grant.host !== 'string' || !Number.isFinite(grant.until)) return false;
  if (now > grant.until) return false;
  return hostForUrl(url) === grant.host;
}

module.exports = {
  CONTINUE_GRACE_MS,
  hostForUrl,
  normalizeSiteList,
  gateDecision,
  createContinueGrant,
  isRedirectBypassed,
};
