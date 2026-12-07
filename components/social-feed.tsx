'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { User } from 'firebase/auth'
import { addDoc, collection, deleteDoc, doc, getDoc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, where } from 'firebase/firestore'
import { createDb } from '@/lib/firebase/client'
import { createPostDraft, type PlayerData, type PostMedia } from '@/lib/firebase/data'

type Preview = { key: string; file: File; url: string }
type FeedPost = { id: string; authorId: string; body: string; visibility: string; media: PostMedia[]; createdAt: Date | null; authorName: string; handle: string; headline: string; authorType: 'player' | 'team' }
export type CloudinaryUpload = { secure_url: string; public_id: string; asset_id: string; resource_type: 'image' | 'video'; format: string; bytes: number; width?: number; height?: number; duration?: number }

const MAX_FILES = 4
const IMAGE_LIMIT = 12 * 1024 * 1024
const VIDEO_LIMIT = 50 * 1024 * 1024
const ALLOWED_IMAGES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
const ALLOWED_VIDEOS = new Set(['video/mp4', 'video/webm', 'video/quicktime'])
const formatBytes = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]?.toUpperCase() ?? '').join('') || 'A'

export function uploadToCloudinary(file: File, token: string, onProgress: (value: number) => void) {
  return new Promise<CloudinaryUpload>(async (resolve, reject) => {
    try {
      const signResponse = await fetch('/api/cloudinary/sign-upload', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ contentType: file.type, size: file.size }),
      })
      const signed = await signResponse.json() as { error?: string; cloudName?: string; apiKey?: string; resourceType?: 'image' | 'video'; params?: Record<string, string>; signature?: string }
      if (!signResponse.ok || !signed.cloudName || !signed.apiKey || !signed.resourceType || !signed.params || !signed.signature) throw new Error(signed.error || 'Could not start this upload.')
      const data = new FormData()
      data.append('file', file)
      data.append('api_key', signed.apiKey)
      data.append('signature', signed.signature)
      Object.entries(signed.params).forEach(([key, value]) => data.append(key, value))
      const request = new XMLHttpRequest()
      request.open('POST', `https://api.cloudinary.com/v1_1/${signed.cloudName}/${signed.resourceType}/upload`)
      request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(Math.round(event.loaded / event.total * 100)) }
      request.onerror = () => reject(new Error('Network interrupted during media upload. Check your connection and retry.'))
      request.onload = () => {
        let response: CloudinaryUpload & { error?: { message?: string } }
        try { response = JSON.parse(request.responseText) as typeof response } catch { reject(new Error('Cloudinary returned an unreadable response.')); return }
        if (request.status < 200 || request.status >= 300 || !response.secure_url || !response.asset_id) {
          const cloudError = response.error?.message || ''
          reject(new Error(/invalid cloud_name/i.test(cloudError)
            ? 'Photo and video uploads are temporarily misconfigured. Try again later.'
            : cloudError || 'Photo or video upload failed. Check your connection and try again.'))
          return
        }
        onProgress(100)
        resolve(response)
      }
      request.send(data)
    } catch (error) { reject(error instanceof Error ? error : new Error('Could not start this upload.')) }
  })
}

export function SocialFeed({ user, profile, onSignIn }: { user: User | null; profile: Pick<PlayerData, 'id' | 'accountType' | 'displayName' | 'headline' | 'primaryGameId' | 'rankLabel'> | null; onSignIn: () => void }) {
  const [posts, setPosts] = useState<FeedPost[]>([])
  const [feedFilter, setFeedFilter] = useState<'all' | 'highlights' | 'updates'>('all')
  const [previews, setPreviews] = useState<Preview[]>([])
  const [body, setBody] = useState('')
  const [visibility, setVisibility] = useState<'public' | 'private'>('public')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<number[]>([])
  const [message, setMessage] = useState('')
  const [error, setError] = useState(false)
  const [feedError, setFeedError] = useState('')
  const [likedPosts, setLikedPosts] = useState<Set<string>>(new Set())
  const [likeBusy, setLikeBusy] = useState<string | null>(null)
  const [commentsOpen, setCommentsOpen] = useState<string | null>(null)
  const [comments, setComments] = useState<Array<{ id: string; authorName: string; body: string; createdAt: Date | null }>>([])
  const [commentBody, setCommentBody] = useState('')
  const [commentBusy, setCommentBusy] = useState(false)
  const [commentError, setCommentError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const previewsRef = useRef(previews)
  const selectedBytes = useMemo(() => previews.reduce((total, preview) => total + preview.file.size, 0), [previews])
  const visiblePosts = useMemo(() => posts.filter((post) => feedFilter === 'all' || (feedFilter === 'highlights' ? post.media.length > 0 : post.media.length === 0)), [posts, feedFilter])

  useEffect(() => {
    if (!user?.emailVerified) { setPosts([]); setLoading(false); return }
    setLoading(true)
    const feedQuery = query(collection(createDb(), 'posts'), where('visibility', '==', 'public'), orderBy('createdAt', 'desc'), limit(30))
    return onSnapshot(feedQuery, async (snapshot) => {
      try {
        const authors = new Map<string, { name: string; handle: string; headline: string; accountType: 'player' | 'team' }>()
        await Promise.all([...new Set(snapshot.docs.map((row) => String(row.data().authorId ?? '')))].filter(Boolean).map(async (uid) => {
          try {
            const author = await getDoc(doc(createDb(), 'users', uid))
            if (author.exists()) { const data = author.data(); authors.set(uid, { name: String(data.displayName || 'Arcanix player'), handle: String(data.handle || ''), headline: String(data.headline || ''), accountType: data.accountType === 'team' ? 'team' : 'player' }) }
          } catch { /* A private or legacy profile must not take down public posts. */ }
        }))
        setPosts(snapshot.docs.filter((row) => row.data().deletedAt == null).map((row) => {
          const data = row.data(), author = authors.get(String(data.authorId))
          return { id: row.id, authorId: String(data.authorId), body: String(data.body || ''), visibility: String(data.visibility || 'public'), media: Array.isArray(data.media) ? data.media as PostMedia[] : [], createdAt: data.createdAt?.toDate?.() ?? null, authorName: author?.name || 'Arcanix player', handle: author?.handle || '', headline: author?.headline || '', authorType: author?.accountType || 'player' }
        }))
        setFeedError('')
      } catch { setFeedError('The feed could not load. Check your connection and try again.') }
      setLoading(false)
    }, () => { setFeedError('Your feed is unavailable. Verify your email and try again.'); setLoading(false) })
  }, [user?.uid, user?.emailVerified])

  useEffect(() => { previewsRef.current = previews }, [previews])
  useEffect(() => () => previewsRef.current.forEach((preview) => URL.revokeObjectURL(preview.url)), [])

  useEffect(() => {
    if (!commentsOpen || !user?.emailVerified) { setComments([]); return }
    const commentsQuery = query(collection(createDb(), 'posts', commentsOpen, 'comments'), orderBy('createdAt', 'asc'), limit(20))
    return onSnapshot(commentsQuery, async (snapshot) => {
      const rows = await Promise.all(snapshot.docs.map(async (row) => {
        const data = row.data(), authorId = String(data.authorId || ''), author = authorId ? await getDoc(doc(createDb(), 'users', authorId)) : null
        return { id: row.id, authorName: author?.exists() ? String(author.data().displayName || 'Arcanix player') : 'Arcanix player', body: String(data.body || ''), createdAt: data.createdAt?.toDate?.() ?? null }
      }))
      setComments(rows)
    }, () => setCommentError('Comments could not load.'))
  }, [commentsOpen, user?.emailVerified])

  const addFiles = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    setMessage(''); setError(false)
    const candidates = Array.from(event.target.files ?? [])
    if (previews.length + candidates.length > MAX_FILES) { setMessage(`Add up to ${MAX_FILES} photos or videos to one post.`); setError(true); event.target.value = ''; return }
    const next: Preview[] = []
    for (const file of candidates) {
      const image = ALLOWED_IMAGES.has(file.type), video = ALLOWED_VIDEOS.has(file.type)
      if (!image && !video) { setMessage(`${file.name}: choose a JPG, PNG, WebP, AVIF, MP4, WebM, or MOV file.`); setError(true); continue }
      if (file.size > (image ? IMAGE_LIMIT : VIDEO_LIMIT)) { setMessage(`${file.name}: ${image ? 'photos must be 12 MB or smaller' : 'videos must be 50 MB or smaller'}.`); setError(true); continue }
      next.push({ key: `${file.name}-${file.lastModified}-${Math.random().toString(36).slice(2)}`, file, url: URL.createObjectURL(file) })
    }
    setPreviews((current) => [...current, ...next])
    if (next.length > 0 && visibility === 'private') {
      setVisibility('public')
      setMessage('Audience changed to Everyone because attached Cloudinary media uses public links.')
    }
    event.target.value = ''
  }, [previews.length, visibility])

  function removePreview(key: string) {
    setPreviews((current) => { const removed = current.find((preview) => preview.key === key); if (removed) URL.revokeObjectURL(removed.url); return current.filter((preview) => preview.key !== key) })
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage(''); setError(false)
    const text = body.trim()
    if (!text && previews.length === 0) { setMessage('Add a highlight, update, photo, or clip before publishing.'); setError(true); return }
    if (text.length > 5000) { setMessage('Keep posts under 5,000 characters.'); setError(true); return }
    if (visibility === 'private' && previews.length > 0) { setMessage('Cloudinary media links are public. Set the audience to Everyone before attaching photos or videos.'); setError(true); return }
    if (!user?.emailVerified || !profile || profile.id !== user.uid) { setMessage('Verify your email and finish your player profile before posting.'); setError(true); return }
    setBusy(true); setProgress(previews.map(() => 0))
    try {
      const token = await user.getIdToken()
      const media: PostMedia[] = []
      for (let index = 0; index < previews.length; index++) {
        const uploaded = await uploadToCloudinary(previews[index].file, token, (value) => setProgress((current) => current.map((item, i) => i === index ? value : item)))
        media.push({ url: uploaded.secure_url, publicId: uploaded.public_id, assetId: uploaded.asset_id, resourceType: uploaded.resource_type, format: uploaded.format, bytes: uploaded.bytes, width: uploaded.width ?? null, height: uploaded.height ?? null, duration: uploaded.duration ?? null })
      }
      await createPostDraft(user.uid, text, visibility, media)
      previews.forEach((preview) => URL.revokeObjectURL(preview.url))
      setPreviews([]); setBody(''); setProgress([]); setMessage('Your post is live in the arena.');
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Your post could not be published. Please retry.')
      setError(true)
    }
    setBusy(false)
  }

  async function toggleLike(postId: string) {
    if (!user?.emailVerified) { onSignIn(); return }
    if (likeBusy) return
    setLikeBusy(postId)
    const like = doc(createDb(), 'posts', postId, 'likes', user.uid)
    try {
      const existing = await getDoc(like)
      if (existing.exists()) { await deleteDoc(like); setLikedPosts((current) => { const next = new Set(current); next.delete(postId); return next }) }
      else { await setDoc(like, { uid: user.uid, createdAt: serverTimestamp() }); setLikedPosts((current) => new Set(current).add(postId)) }
    } catch { setMessage('Could not save your reaction. Verify your account and try again.'); setError(true) }
    setLikeBusy(null)
  }

  async function submitComment(event: FormEvent<HTMLFormElement>, postId: string) {
    event.preventDefault(); setCommentError('')
    const text = commentBody.trim()
    if (!user?.emailVerified || !profile || !text || text.length > 1000) { setCommentError('Sign in with a verified profile and write a comment under 1,000 characters.'); return }
    setCommentBusy(true)
    try { await addDoc(collection(createDb(), 'posts', postId, 'comments'), { authorId: user.uid, authorName: profile.displayName, body: text, createdAt: serverTimestamp() }); setCommentBody('') }
    catch { setCommentError('Comment could not be published. Please try again.') }
    setCommentBusy(false)
  }

  const uploadLabel = progress.length ? `Uploading ${Math.min(progress.filter((value) => value === 100).length + 1, progress.length)} of ${progress.length}` : 'Publish to the arena'

  return <section id="feed" className="arena-feed-section">
    <div className="feed-heading"><div><p className="eyebrow">THE PLAYER NETWORK</p><h2>Your arena, <em>in motion.</em></h2><p>Scrims, highlights, roster moves, and the people behind the plays.</p></div><span className="feed-live"><i /> LIVE PLAYER FEED</span></div>
    <div className="arena-layout">
      <aside className="arena-rail" aria-label="Player profile summary">
        <article className="mini-profile-card">
          <div className="mini-cover"><span>{profile?.accountType === 'team' ? 'TEAM HQ / 001' : 'PLAYER CARD / 001'}</span></div>
          <div className="mini-avatar">{profile ? initials(profile.displayName) : 'A'}</div>
          <h3>{profile?.displayName || 'Your esports identity'}</h3>
          <p>{profile?.headline || (profile?.accountType === 'team' ? 'Recruit. Compete. Build a roster.' : 'Find your role. Make your next move.')}</p>
          <div className="mini-profile-meta">{profile?.primaryGameId || 'CHOOSE YOUR GAME'}<span>{profile?.rankLabel || 'RANK YOUR SKILL'}</span></div>
          {user ? <a className="rail-action" href="#talent">Explore players <span>↗</span></a> : <button className="rail-action" onClick={onSignIn}>Build your player card <span>↗</span></button>}
        </article>
        <article className="trend-card"><div className="rail-title">GAME RADAR <span>↗</span></div>{['VALORANT', 'BGMI', 'COUNTER-STRIKE 2', 'APEX LEGENDS'].map((game, index) => <div className="trend-item" key={game}><small>0{index + 1} / ESPORTS</small><strong>{game}</strong></div>)}<a href="#talent">Find players by game ↗</a></article>
      </aside>

      <div className="feed-main-column">
        <form className="arena-composer" onSubmit={publish}>
          <div className="composer-top"><div className="composer-avatar">{profile ? initials(profile.displayName) : 'A'}</div><label className="sr-only" htmlFor="arena-post">Write an update</label><textarea id="arena-post" value={body} onChange={(event) => setBody(event.target.value)} maxLength={5000} placeholder={user ? 'What’s happening in your game?' : 'Sign in to share your next play…'} disabled={!user || busy} /></div>
          {previews.length > 0 && <div className="composer-previews">{previews.map((preview, index) => <div className="composer-preview" key={preview.key}>{preview.file.type.startsWith('video/') ? <video src={preview.url} muted playsInline /> : <img src={preview.url} alt={`Selected upload ${index + 1}`} />}{busy && <div className="upload-overlay"><span>{progress[index] ?? 0}%</span><i style={{ width: `${progress[index] ?? 0}%` }} /></div>}{!busy && <button type="button" aria-label={`Remove ${preview.file.name}`} onClick={() => removePreview(preview.key)}>×</button>}<small>{preview.file.name} · {formatBytes(preview.file.size)}</small></div>)}</div>}
          <div className="composer-bottom"><div className="composer-tools"><button type="button" className="composer-tool" onClick={() => inputRef.current?.click()} disabled={!user || busy}>▧ <span>Photo / video</span></button><input ref={inputRef} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm,video/quicktime" multiple onChange={addFiles} /><span className="composer-limit">{previews.length}/{MAX_FILES} · {selectedBytes ? formatBytes(selectedBytes) : '12 MB photo · 50 MB video'}</span></div><label className="visibility-select"><span className="sr-only">Post audience</span><select value={visibility} onChange={(event) => setVisibility(event.target.value as 'public' | 'private')} disabled={busy}><option value="public">◉ Everyone</option><option value="private" disabled={previews.length > 0}>◉ Only me</option></select></label><button className="cta" disabled={!user || busy}>{busy ? uploadLabel : 'Post update ↗'}</button></div>
          {previews.length > 0 && <p className="media-visibility-note" role="note">◉ Everyone can view this post because Cloudinary media links are public. Remove media to use Only me.</p>}
          {!user && <div className="signin-to-post"><span>Join the network to post your clips and connect with teams.</span><button type="button" onClick={onSignIn}>Sign in / Join ↗</button></div>}
          {message && <p className={`post-message ${error ? 'post-error' : ''}`} role="status">{message}</p>}
        </form>

        <div className="feed-tabs" role="tablist" aria-label="Filter arena updates"><button type="button" role="tab" aria-selected={feedFilter === 'all'} className={feedFilter === 'all' ? 'active' : ''} onClick={() => setFeedFilter('all')}>For you</button><button type="button" role="tab" aria-selected={feedFilter === 'highlights'} className={feedFilter === 'highlights' ? 'active' : ''} onClick={() => setFeedFilter('highlights')}>Highlights</button><button type="button" role="tab" aria-selected={feedFilter === 'updates'} className={feedFilter === 'updates' ? 'active' : ''} onClick={() => setFeedFilter('updates')}>Updates</button><span className="feed-count">{visiblePosts.length} POSTS</span></div>
        {loading ? <div className="feed-empty"><span className="loading-orbit" /><p>Loading the arena…</p></div> : feedError ? <div className="feed-empty feed-error"><strong>Feed connection paused</strong><p>{feedError}</p></div> : visiblePosts.length === 0 ? <div className="feed-empty"><span className="empty-mark">A</span><p className="eyebrow">{posts.length === 0 ? 'FIRST ROUND / ZERO POSTS' : feedFilter === 'highlights' ? 'NO HIGHLIGHTS IN THIS VIEW' : 'NO UPDATES IN THIS VIEW'}</p><h3>{posts.length === 0 ? 'The next highlight starts here.' : feedFilter === 'highlights' ? 'No clips in this feed yet.' : 'No text updates in this feed yet.'}</h3><p>{user ? posts.length === 0 ? 'Share a scrim moment, tournament result, roster call, or the clip you are proud of.' : 'Try another feed filter to see more updates.' : 'Sign in to find the community and catch the next play.'}</p>{user ? <button className="link" onClick={() => document.getElementById('arena-post')?.focus()}>Start the conversation ↓</button> : <button className="link" onClick={onSignIn}>Enter the arena ↗</button>}</div> : <div className="arena-post-list">{visiblePosts.map((post) => <article className="arena-post" key={post.id}>
          <div className="post-author"><div className="post-avatar">{initials(post.authorName)}</div><div><a className="post-author-name" href={post.handle ? `/players/${encodeURIComponent(post.handle)}` : '#talent'}>{post.authorName}</a><span>@{post.handle || 'player'}{post.headline ? ` · ${post.headline}` : ''}</span></div><span className={`post-kind ${post.authorType}`}>{post.authorType === 'team' ? 'TEAM UPDATE' : 'PLAYER UPDATE'}</span></div>
          {post.body && <p className="post-body">{post.body}</p>}
          {post.media.length > 0 && <div className={`post-gallery gallery-${Math.min(post.media.length, 4)}`}>{post.media.slice(0, 4).map((media) => media.resourceType === 'video' ? <video key={media.assetId} src={media.url} controls playsInline preload="metadata" /> : <img key={media.assetId} src={media.url} alt={`${post.authorName} esports highlight`} loading="lazy" />)}</div>}
          <div className="post-metadata"><span>{post.createdAt ? post.createdAt.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Just now'}</span><span>·</span><span>{post.visibility === 'private' ? 'Only me' : 'Public post'}</span>{post.media.length > 0 && <><span>·</span><span>{post.media.length} {post.media.some((item) => item.resourceType === 'video') ? 'media' : 'photo'}</span></>}</div>
          <div className="post-actions"><button type="button" disabled={likeBusy === post.id} aria-pressed={likedPosts.has(post.id)} onClick={() => void toggleLike(post.id)}>{likedPosts.has(post.id) ? '♥' : '♡'} <span>{likedPosts.has(post.id) ? 'Liked' : 'Like'}</span></button><button type="button" aria-expanded={commentsOpen === post.id} onClick={() => { setCommentsOpen((current) => current === post.id ? null : post.id); setCommentError('') }}>◌ <span>Comment</span></button><button type="button" onClick={() => { if (navigator.clipboard) void navigator.clipboard.writeText(`${window.location.origin}/#feed`).then(() => setMessage('Feed link copied.')).catch(() => setMessage('Could not copy the feed link.')); else setMessage('Copy is not available in this browser.') }}>↗ <span>Share</span></button></div>
          {commentsOpen === post.id && <div className="comments-panel"><div className="comments-list">{comments.length ? comments.map((comment) => <p key={comment.id}><strong>{comment.authorName}</strong><span>{comment.body}</span></p>) : <span className="comments-empty">Start the conversation.</span>}</div><form onSubmit={(event) => void submitComment(event, post.id)}><label className="sr-only" htmlFor={`comment-${post.id}`}>Write a comment</label><input id={`comment-${post.id}`} value={commentBody} onChange={(event) => setCommentBody(event.target.value)} maxLength={1000} placeholder={user ? 'Add a thoughtful comment…' : 'Sign in to comment'} disabled={!user || commentBusy} /><button disabled={!user || commentBusy || !commentBody.trim()}>{commentBusy ? 'Posting…' : 'Send ↗'}</button></form>{commentError && <p role="status" className="post-error">{commentError}</p>}</div>}
        </article>)}</div>}
      </div>

      <aside className="arena-right-rail" aria-label="Esports network">
        <article className="network-card"><div className="rail-title">NETWORK STATUS <span className="network-online"><i /> {user ? 'CONNECTED' : 'OPEN'}</span></div><strong>Every next play<br />starts with a <em>connection.</em></strong><p>Build your player identity, find teammates, and make it easier for teams to discover you.</p><a href="#talent">Discover players ↗</a></article>
        <article className="network-card mini-cta"><span>YOUR NEXT MOVE / 01</span><h3>{user ? 'Make your player card count.' : 'A name in the lobby. A profile on the map.'}</h3><button onClick={user ? () => document.getElementById('talent')?.scrollIntoView({ behavior: 'smooth' }) : onSignIn}>{user ? 'Explore talent' : 'Create your identity'} ↗</button></article>
        <p className="network-footnote">PLAYER FIRST. TEAM READY.<br />BUILT FOR THE NEXT PLAY.</p>
      </aside>
    </div>
  </section>
}
