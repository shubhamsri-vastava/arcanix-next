'use client'

import { useEffect, useState } from 'react'

type Article = { title: string; url: string; publishedAt: string; source: string }
type Feed = { articles: Article[]; updatedAt: string; error?: string }

export function GamingNews() {
  const [feed, setFeed] = useState<Feed | null>(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let active = true
    const refresh = async () => {
      try { const response = await fetch('/api/news'); const data = await response.json() as Feed; if (active) setFeed(data) }
      catch { if (active) setFeed({ articles: [], updatedAt: '', error: 'Gaming news is temporarily unavailable.' }) }
      finally { if (active) setLoading(false) }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 60 * 60 * 1000)
    return () => { active = false; window.clearInterval(timer) }
  }, [])

  return <section className="gaming-news section" aria-labelledby="gaming-news-title">
    <div className="gaming-news-heading"><div><p className="eyebrow">WORLDWIDE / LIVE DESK</p><h2 id="gaming-news-title">Gaming <em>news.</em></h2></div><span>HOURLY REFRESH · GOOGLE NEWS</span></div>
    {loading ? <p className="gaming-news-state">Loading the latest stories…</p> : feed?.articles.length ? <div className="gaming-news-grid">{feed.articles.slice(0, 8).map((article, index) => <article className="gaming-news-card" key={`${article.url}-${index}`}><span className="gaming-news-source">{article.source}</span><h3><a href={article.url} target="_blank" rel="noopener noreferrer">{article.title}</a></h3><time>{article.publishedAt ? new Date(article.publishedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Latest'}</time></article>)}</div> : <p className="gaming-news-state">{feed?.error || 'No stories are available right now.'}</p>}
    <p className="gaming-news-attribution">Headlines via Google News RSS. Articles open at their original publishers.</p>
  </section>
}
