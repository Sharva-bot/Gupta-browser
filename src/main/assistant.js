// Gupta Quick Summary: one factual answer anchored to the strip's bot button.
// Backed by free, key-less public APIs only:
//   1. DuckDuckGo Instant Answer (abstracts, definitions, direct answers)
//   2. Wikipedia search + REST summary (fallback for "who/what is X" queries)
// One topic at a time: no chat history, no API key, no model picker.
const WIKIPEDIA_API = (term) =>
  `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(term)}`;
const WIKIPEDIA_SEARCH_API = (term) =>
  `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(term)}&format=json&srlimit=1&origin=*`;
const DUCKDUCKGO_API = (term) =>
  `https://api.duckduckgo.com/?q=${encodeURIComponent(term)}&format=json&no_html=1&skip_disambig=1`;
const MAX_TERM = 300;
const TIMEOUT_MS = 15000;

function sanitizeTerm(term) {
  if (typeof term !== 'string') return null;
  const trimmed = term.replace(/\s+/g, ' ').trim();
  if (!trimmed || trimmed.length > MAX_TERM) return null;
  return trimmed;
}

function plainText(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function firstText(...values) {
  for (const value of values) {
    const text = plainText(value);
    if (text) return text;
  }
  return '';
}

async function getJson(url, fetchImpl) {
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) return null;
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function wikiSummary(term, { fetchImpl = fetch } = {}) {
  const clean = sanitizeTerm(term);
  if (!clean) return { error: 'again' };
  let response;
  try {
    response = await fetchImpl(WIKIPEDIA_API(clean), {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { error: 'error' };
  }
  if (response.status === 404) return { error: 'again' };
  if (!response.ok) return { error: 'error' };
  try {
    const data = await response.json();
    const title =
      typeof data.title === 'string' && data.title ? data.title : null;
    const extract =
      typeof data.extract === 'string' && data.extract ? data.extract : null;
    const url = data && data.content_urls && data.content_urls.page
      ? data.content_urls.page.url
      : null;
    if (!extract) return { error: 'error' };
    return { title, extract, url };
  } catch {
    return { error: 'error' };
  }
}

/** DuckDuckGo's free Instant Answer API: strongest for definitions, direct
 * answers ("capital of France") and popular entities. Empty for many long-tail
 * queries, which is what the Wikipedia fallback is for. */
async function duckDuckGoAnswer(term, fetchImpl) {
  let data;
  try {
    data = await getJson(DUCKDUCKGO_API(term), fetchImpl);
  } catch {
    return null;
  }
  if (!data) return null;
  const answer = firstText(data.Answer, data.AbstractText, data.Definition);
  if (!answer) return null;
  const url = firstText(data.AbstractURL, data.DefinitionURL) || null;
  return {
    answer,
    title: firstText(data.Heading) || null,
    url,
    source: 'duckduckgo',
  };
}

/** Wikipedia: exact-title summary first (fast, no search hop), then search for
 * the most relevant page. Covers the "who is X" phrasing Google-style answers
 * that the exact-title lookup 404s on. */
async function wikipediaAnswer(term, fetchImpl) {
  const direct = await wikiSummary(term, { fetchImpl });
  if (!direct.error && direct.extract) {
    return {
      answer: direct.extract,
      title: direct.title,
      url: direct.url,
      source: 'wikipedia',
    };
  }
  let data;
  try {
    data = await getJson(WIKIPEDIA_SEARCH_API(term), fetchImpl);
  } catch {
    return null;
  }
  const title = data?.query?.search?.[0]?.title;
  if (typeof title !== 'string' || !title) return null;
  const summary = await wikiSummary(title, { fetchImpl });
  if (summary.error || !summary.extract) return null;
  return {
    answer: summary.extract,
    title: summary.title,
    url: summary.url,
    source: 'wikipedia',
  };
}

/** The one entry point the overlay calls. Returns `{ answer, title, url,
 * source }` or `{ error: 'again' | 'error' }`. */
async function answerQuestion(term, { fetchImpl = fetch } = {}) {
  const clean = sanitizeTerm(term);
  if (!clean) return { error: 'again' };
  const ddg = await duckDuckGoAnswer(clean, fetchImpl);
  if (ddg) return ddg;
  const wiki = await wikipediaAnswer(clean, fetchImpl);
  if (wiki) return wiki;
  return { error: 'again' };
}

module.exports = { answerQuestion, duckDuckGoAnswer, wikipediaAnswer, wikiSummary, sanitizeTerm, maxTerm: MAX_TERM };
