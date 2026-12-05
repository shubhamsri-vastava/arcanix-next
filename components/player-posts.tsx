'use client'

import { FormEvent, useCallback, useEffect, useState } from 'react'
import { getAuth } from 'firebase/auth'
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore'
import { createDb } from '@/lib/firebase/client'
import { createPostDraft } from '@/lib/firebase/data'

type Post = { id: string; body: string; visibility: string; createdAt: string; media: Array<{ url: string; resourceType: 'image' | 'video'; assetId: string }> }
function parseVisibility(value: string): 'public' | 'connections' | 'private' { return value === 'connections' || value === 'private' ? value : 'public' }

export function PlayerPosts({ userId }: { userId: string }) {
  const [posts, setPosts] = useState<Post[]>([])
  const [visibility, setVisibility] = useState<'public' | 'connections' | 'private'>('public')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const loadPosts = useCallback(async () => {
    setLoading(true)
    try {
      const result = await getDocs(query(collection(createDb(), 'posts'), where('authorId', '==', userId), orderBy('createdAt', 'desc'), limit(30)))
      setPosts(result.docs.filter((row) => row.data().deletedAt == null).map((row) => { const post = row.data(); return { id: row.id, body: post.body, visibility: post.visibility, createdAt: post.createdAt?.toDate?.().toISOString?.() ?? '', media: Array.isArray(post.media) ? post.media : [] } }))
    } catch { setMessage('Your posts could not be loaded.') }
    setLoading(false)
  }, [userId])
  useEffect(() => { void loadPosts() }, [loadPosts])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage('')
    const form = event.currentTarget, values = new FormData(form), body = String(values.get('body') ?? '').trim(), user = getAuth().currentUser
    if (!body || body.length > 5000) { setMessage('Write a post between 1 and 5,000 characters.'); return }
    if (!user || user.uid !== userId || !user.emailVerified) { setMessage('Verify your account and sign in again to post.'); return }
    setBusy(true)
    try { await createPostDraft(userId, body, visibility); form.reset(); setMessage('Post published.'); await loadPosts() }
    catch { setMessage('Post could not be saved. Check Firebase Firestore rules and try again.') }
    setBusy(false)
  }
  return <section className="profile-section post-feed"><h2>Player posts</h2><form className="post-composer" onSubmit={submit}><label className="sr-only" htmlFor="post-body">Write a post</label><textarea id="post-body" name="body" maxLength={5000} placeholder="Share a team update, tournament result, or what you are working on…" required /><div className="post-compose-controls"><select aria-label="Post visibility" value={visibility} onChange={(event) => setVisibility(parseVisibility(event.target.value))}><option value="public">Public</option><option value="private">Only me</option></select><button className="cta" disabled={busy}>{busy ? 'Publishing…' : 'Publish post'}</button></div>{message && <p className="post-message" role="status">{message}</p>}</form>{loading ? <div className="status-block">Loading your posts…</div> : posts.length ? <div className="posts-list">{posts.map((post) => <article className="post-card" key={post.id}>{post.body && <p>{post.body}</p>}{post.media.length > 0 && <div className="post-media-grid">{post.media.map((media) => media.resourceType === 'video' ? <video key={media.assetId} src={media.url} controls playsInline preload="metadata" /> : <img key={media.assetId} src={media.url} alt="Player post media" loading="lazy" />)}</div>}<small>{post.createdAt ? new Date(post.createdAt).toLocaleDateString() : 'Just now'} · {post.visibility}</small></article>)}</div> : <p className="status-block">Your posts will appear here. Share an update to start your player profile feed.</p>}</section>
}
