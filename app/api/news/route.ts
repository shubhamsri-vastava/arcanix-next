export const revalidate = 3600

const FEED_URL = 'https://news.google.com/rss/search?q=(esports+OR+gaming+OR+video+games)+tournament&hl=en-US&gl=US&ceid=US:en'
const decode = (value: string) => value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
const tag = (xml: string, name: string) => decode(xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'))?.[1]?.trim() ?? '')

export async function GET() {
  try {
    const response = await fetch(FEED_URL, { next: { revalidate: 3600 }, headers: { 'user-agent': 'ArcanixGamingNews/1.0' } })
    if (!response.ok) return Response.json({ error: 'News feed is temporarily unavailable.' }, { status: 502, headers: { 'Cache-Control': 'public, s-maxage=300' } })
    const xml = await response.text()
    const articles = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, 12).map(([, item]) => ({
      title: tag(item, 'title'), url: tag(item, 'link'), publishedAt: tag(item, 'pubDate'), source: tag(item, 'source') || 'Google News',
    })).filter((item) => item.title && /^https:\/\//i.test(item.url))
    return Response.json({ articles, updatedAt: new Date().toISOString(), source: 'Google News' }, { headers: { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=300' } })
  } catch {
    return Response.json({ error: 'News feed is temporarily unavailable.' }, { status: 502, headers: { 'Cache-Control': 'public, s-maxage=300' } })
  }
}
