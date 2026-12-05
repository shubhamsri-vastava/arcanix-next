'use client'

import { FormEvent, useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { getAuth } from 'firebase/auth'
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore'
import { createDb } from '@/lib/firebase/client'
import { createPostDraft, type PostMedia } from '@/lib/firebase/data'
import { uploadToCloudinary } from '@/components/social-feed'

type Preview = { key: string; file: File; url: string }
type Post = { id: string; body: string; visibility: string; createdAt: string; media: PostMedia[] }
const MAX_FILES = 4
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
const VIDEO_TYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime'])
const readableSize = (bytes: number) => bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
function parseVisibility(value: string): 'public' | 'private' { return value === 'private' ? 'private' : 'public' }

export function PlayerPosts({ userId }: { userId: string }) {
  const [posts, setPosts] = useState<Post[]>([])
  const [visibility, setVisibility] = useState<'public' | 'private'>('public')
  const [previews, setPreviews] = useState<Preview[]>([])
  const [progress, setProgress] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [isError, setIsError] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const previewsRef = useRef(previews)

  const loadPosts = useCallback(async () => {
    setLoading(true)
    try {
      const result = await getDocs(query(collection(createDb(), 'posts'), where('authorId', '==', userId), orderBy('createdAt', 'desc'), limit(30)))
      setPosts(result.docs.filter((row) => row.data().deletedAt == null).map((row) => { const post = row.data(); return { id: row.id, body: String(post.body ?? ''), visibility: String(post.visibility ?? 'public'), createdAt: post.createdAt?.toDate?.().toISOString?.() ?? '', media: Array.isArray(post.media) ? post.media as PostMedia[] : [] } }))
      setMessage('')
    } catch { setMessage('Your posts could not load. Check your connection and try again.'); setIsError(true) }
    setLoading(false)
  }, [userId])

  useEffect(() => { void loadPosts() }, [loadPosts])
  useEffect(() => { previewsRef.current = previews }, [previews])
  useEffect(() => () => previewsRef.current.forEach((preview) => URL.revokeObjectURL(preview.url)), [])

  function addFiles(event: ChangeEvent<HTMLInputElement>) {
    setMessage(''); setIsError(false)
    const candidates = Array.from(event.target.files ?? [])
    if (previews.length + candidates.length > MAX_FILES) { setMessage(`Attach up to ${MAX_FILES} photos or videos to one post.`); setIsError(true); event.target.value = ''; return }
    const additions: Preview[] = []
    for (const file of candidates) {
      const image = IMAGE_TYPES.has(file.type), video = VIDEO_TYPES.has(file.type)
      if (!image && !video) { setMessage(`${file.name}: use JPG, PNG, WebP, AVIF, MP4, WebM, or MOV.`); setIsError(true); continue }
      if (file.size > (image ? 12 : 50) * 1024 * 1024) { setMessage(`${file.name}: ${image ? 'Photos' : 'Videos'} must be ${image ? '12' : '50'} MB or smaller.`); setIsError(true); continue }
      additions.push({ key: `${file.name}-${file.lastModified}-${Math.random().toString(36).slice(2)}`, file, url: URL.createObjectURL(file) })
    }
    setPreviews((current) => [...current, ...additions])
    if (additions.length > 0 && visibility === 'private') {
      setVisibility('public')
      setMessage('Audience changed to Everyone because attached Cloudinary media uses public links.')
    }
    event.target.value = ''
  }

  function removePreview(key: string) {
    setPreviews((current) => current.filter((preview) => {
      if (preview.key !== key) return true
      URL.revokeObjectURL(preview.url)
      return false
    }))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage(''); setIsError(false)
    const form = event.currentTarget, values = new FormData(form), body = String(values.get('body') ?? '').trim(), user = getAuth().currentUser
    if (!body && previews.length === 0) { setMessage('Write an update or attach a photo/video first.'); setIsError(true); return }
    if (visibility === 'private' && previews.length) { setMessage('Photo and video links are public. Choose Everyone before attaching media.'); setIsError(true); return }
    if (!user || user.uid !== userId || !user.emailVerified) { setMessage('Verify your email and sign in again before posting.'); setIsError(true); return }
    setBusy(true); setProgress(previews.map(() => 0))
    try {
      const token = await user.getIdToken()
      const media: PostMedia[] = []
      for (let index = 0; index < previews.length; index++) {
        const uploaded = await uploadToCloudinary(previews[index].file, token, (value) => setProgress((current) => current.map((item, i) => i === index ? value : item)))
        media.push({ url: uploaded.secure_url, publicId: uploaded.public_id, assetId: uploaded.asset_id, resourceType: uploaded.resource_type, format: uploaded.format, bytes: uploaded.bytes, width: uploaded.width ?? null, height: uploaded.height ?? null, duration: uploaded.duration ?? null })
      }
      await createPostDraft(userId, body, visibility, media)
      previews.forEach((preview) => URL.revokeObjectURL(preview.url))
      setPreviews([]); setProgress([]); setMessage('Your update is live in the arena.'); form.reset(); await loadPosts()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Your post could not be published. Please retry.')
      setIsError(true)
    }
    setBusy(false)
  }

  return <section className="profile-section post-feed dashboard-post-feed">
    <div className="dashboard-post-heading"><div><p className="eyebrow">YOUR PLAYER NETWORK</p><h2>Share your next play.</h2></div><span>FIRESTORE · LIVE</span></div>
    <form className="post-composer dashboard-post-composer" onSubmit={submit}>
      <label className="sr-only" htmlFor="dashboard-post-body">Write a post</label>
      <textarea id="dashboard-post-body" name="body" maxLength={5000} placeholder="Share a highlight, roster update, tournament result, or what you’re practicing…" />
      {previews.length > 0 && <div className="composer-previews">{previews.map((preview, index) => <div className="composer-preview" key={preview.key}>
        {preview.file.type.startsWith('video/') ? <video src={preview.url} muted playsInline /> : <img src={preview.url} alt={`Preview of ${preview.file.name}`} />}
        <button type="button" onClick={() => removePreview(preview.key)} aria-label={`Remove ${preview.file.name}`} disabled={busy}>×</button>
        <small>{preview.file.name} · {progress.length ? `${progress[index] ?? 0}%` : readableSize(preview.file.size)}</small>
        {progress.length > 0 && <span className="upload-overlay"><i style={{ width: `${progress[index] ?? 0}%` }} />{progress[index] ?? 0}%</span>}
      </div>)}</div>}
      <div className="post-compose-controls dashboard-post-controls">
        <label className="post-file-picker"><input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm,video/quicktime" multiple onChange={addFiles} disabled={busy || previews.length >= MAX_FILES} />▧ Photo / video <span>{previews.length}/{MAX_FILES}</span></label>
        <select aria-label="Post audience" value={visibility} onChange={(event) => setVisibility(parseVisibility(event.target.value))}><option value="public">Everyone</option><option value="private" disabled={previews.length > 0}>Only me</option></select>
        <button className="cta" disabled={busy}>{busy ? 'Uploading…' : 'Post to arena ↗'}</button>
      </div>
      <p className="post-media-note">Up to 4 files · photos 12 MB max · videos 50 MB max · Cloudinary secured upload</p>
      {previews.length > 0 && <p className="media-visibility-note" role="note">◉ Everyone can view this post because Cloudinary media links are public. Remove media to use Only me.</p>}
      {message && <p className={`post-message${isError ? ' post-error' : ''}`} role="status">{message}</p>}
    </form>
    {loading ? <div className="status-block">Loading your posts…</div> : posts.length ? <div className="posts-list">{posts.map((post) => <article className="post-card" key={post.id}>
      {post.body && <p>{post.body}</p>}
      {post.media.length > 0 && <div className="post-media-grid">{post.media.map((media) => media.resourceType === 'video' ? <video key={media.assetId} src={media.url} controls playsInline preload="metadata" /> : <img key={media.assetId} src={media.url} alt="Player post media" loading="lazy" />)}</div>}
      <small>{post.createdAt ? new Date(post.createdAt).toLocaleDateString() : 'Just now'} · {post.visibility === 'private' ? 'Only me' : 'Everyone'}</small>
    </article>)}</div> : <div className="dashboard-post-empty"><span>✦</span><strong>Your story starts here.</strong><p>Post a photo, clip, or update. It will appear on your profile and in the live arena feed.</p></div>}
  </section>
}
