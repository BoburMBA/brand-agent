/**
 * Optional web search for trend context. https://tavily.com
 */

const TAVILY_SEARCH = 'https://api.tavily.com/search';

/**
 * @returns {{ snippet: string, sources: Array<{title:string,url:string,publishedDate:string|null,score:number|null}>, answer: string|null, skipped: boolean }}
 */
async function searchWithMeta(apiKey, query) {
  if (!apiKey) {
    return { snippet: '', sources: [], answer: null, skipped: true };
  }

  const res = await fetch(TAVILY_SEARCH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      search_depth: 'basic',
      max_results: 6,
      include_answer: true,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Tavily search failed');

  const sources = (data.results || []).map((r) => ({
    title: r.title || 'Untitled',
    url: r.url || '',
    publishedDate: r.published_date || r.publishedDate || null,
    score: typeof r.score === 'number' ? r.score : null,
  }));

  const lines = [];
  if (data.answer) lines.push(`Summary: ${data.answer}`);
  for (const r of data.results || []) {
    lines.push(`- ${r.title}: ${r.content?.slice(0, 200) || r.url}`);
  }
  const snippet = lines.join('\n').slice(0, 4000);

  return {
    snippet,
    sources,
    answer: typeof data.answer === 'string' ? data.answer : null,
    skipped: false,
  };
}

/** @deprecated Prefer searchWithMeta when you need sources; kept for callers that only need text. */
async function searchSnippet(apiKey, query) {
  const m = await searchWithMeta(apiKey, query);
  if (m.skipped) return '';
  return m.snippet;
}

module.exports = { searchSnippet, searchWithMeta };
