'use client'

import { useEffect, useState } from 'react'
import { onAuthStateChanged, type User } from 'firebase/auth'
import { collection, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, updateDoc } from 'firebase/firestore'
import Link from 'next/link'
import { createAuth, createDb, isFirebaseConfigured } from '@/lib/firebase/client'

type Player = { id: string; accountType: 'player' | 'team'; displayName: string; handle: string; headline: string; bio: string; city: string; countryCode: string; isDiscoverable: boolean; profileVisibility: string; isSuspended: boolean }
type Post = { id: string; authorId: string; body: string; visibility: string; createdAt: Date | null }
type Tab = 'players' | 'posts'

export function AdminWorkspace() {
  const [user, setUser] = useState<User | null>(null)
  const [checking, setChecking] = useState(true)
  const [admin, setAdmin] = useState(false)
  const [tab, setTab] = useState<Tab>('players')
  const [players, setPlayers] = useState<Player[]>([])
  const [posts, setPosts] = useState<Post[]>([])
  const [busyId, setBusyId] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!isFirebaseConfigured()) { setChecking(false); setMessage('Arcanix accounts are unavailable for this deployment.'); return }
    return onAuthStateChanged(createAuth(), async (account) => {
      setChecking(true); setAdmin(false); setMessage('')
      setUser(account)
      if (!account) { setAdmin(false); setChecking(false); return }
      if (!account.emailVerified) { setAdmin(false); setMessage('Verify your Arcanix email before opening the admin workspace.'); setChecking(false); return }
      try { setAdmin(account.email?.toLowerCase() === 'acadmiasri@gmail.com' || (await getDoc(doc(createDb(), 'admins', account.uid))).exists()) }
      catch { setAdmin(false); setMessage('Could not check your administrator access. Try again after signing in.') }
      setChecking(false)
    })
  }, [])

  async function refresh() {
    if (!user || !admin) return
    setMessage('')
    try {
      const db = createDb()
      const [playerRows, postRows] = await Promise.all([
        getDocs(query(collection(db, 'users'), orderBy('updatedAt', 'desc'), limit(100))),
        getDocs(query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(100))),
      ])
      setPlayers(playerRows.docs.map((row) => {
        const data = row.data()
        return { id: row.id, accountType: data.accountType === 'team' ? 'team' as const : 'player' as const, displayName: String(data.displayName ?? ''), handle: String(data.handle ?? ''), headline: String(data.headline ?? ''), bio: String(data.bio ?? ''), city: String(data.city ?? ''), countryCode: String(data.countryCode ?? ''), isDiscoverable: data.isDiscoverable === true, profileVisibility: String(data.profileVisibility ?? 'public'), isSuspended: data.isSuspended === true }
      }))
      setPosts(postRows.docs.map((row) => {
        const data = row.data()
        return { id: row.id, authorId: String(data.authorId ?? ''), body: String(data.body ?? ''), visibility: String(data.visibility ?? 'public'), createdAt: data.createdAt?.toDate?.() ?? null }
      }))
    } catch {
      setMessage('The admin workspace could not load. Confirm this account has administrator access, then try again.')
    }
  }

  useEffect(() => { if (admin) void refresh() }, [admin, user?.uid])

  async function savePlayer(player: Player) {
    setBusyId(player.id); setMessage('')
    try {
      await updateDoc(doc(createDb(), 'users', player.id), {
        displayName: player.displayName.trim(), headline: player.headline.trim() || null,
        bio: player.bio.trim() || null, city: player.city.trim() || null,
        countryCode: player.countryCode.trim().toUpperCase() || null,
        isDiscoverable: player.isDiscoverable, profileVisibility: player.profileVisibility,
        isSuspended: player.isSuspended, updatedAt: serverTimestamp(),
      })
      setMessage(`Saved @${player.handle}.`)
    } catch { setMessage(`Could not save @${player.handle}. Check permissions and try again.`) }
    setBusyId('')
  }

  async function savePost(post: Post) {
    setBusyId(post.id); setMessage('')
    try { await updateDoc(doc(createDb(), 'posts', post.id), { body: post.body.trim(), visibility: post.visibility }); setMessage('Post updated.') }
    catch { setMessage('Could not update this post. Check permissions and try again.') }
    setBusyId('')
  }

  async function removePost(post: Post) {
    if (!window.confirm('Remove this post from Arcanix? This permanently removes the post from Arcanix.')) return
    setBusyId(post.id); setMessage('')
    try { await deleteDoc(doc(createDb(), 'posts', post.id)); setPosts((current) => current.filter((item) => item.id !== post.id)); setMessage('Post removed.') }
    catch { setMessage('Could not remove this post. Check permissions and try again.') }
    setBusyId('')
  }

  return <main className="admin-shell">
    <header className="admin-top"><Link className="brand" href="/"><b>A</b> ARCANIX</Link><span>ARCANIX CONTROL ROOM</span><Link className="admin-back" href="/">Back to the network ↗</Link></header>
    <section className="admin-heading"><p className="eyebrow">TRUSTED OPERATIONS</p><h1>Admin <em>workspace.</em></h1><p>Moderate the player directory and public arena. Changes are protected by Arcanix access controls and an administrator grant.</p></section>
    {checking ? <div className="admin-notice">Verifying your Arcanix session…</div> : !user ? <div className="admin-notice"><h2>Sign in with your Arcanix administrator account.</h2><Link className="cta" href="/?auth=login&role=admin">Admin sign in ↗</Link></div> : !admin ? <div className="admin-notice"><h2>Administrator access is not enabled for this account.</h2><p>The Arcanix owner must grant this account administrator access. Player and team accounts cannot grant themselves admin rights.</p><Link className="admin-back" href="/">Return to Arcanix</Link></div> : <>
      <div className="admin-overview"><article><span>PLAYER & TEAM ACCOUNTS</span><strong>{players.length}</strong><small>Latest 100 accounts</small></article><article><span>ARENA POSTS</span><strong>{posts.length}</strong><small>Latest 100 posts</small></article><article><span>ADMIN ID</span><strong>{user.uid.slice(0, 8)}…</strong><small>ADMIN ID</small></article></div>
      <div className="admin-toolbar"><div className="admin-tabs"><button className={tab === 'players' ? 'selected' : ''} onClick={() => setTab('players')}>Accounts</button><button className={tab === 'posts' ? 'selected' : ''} onClick={() => setTab('posts')}>Posts</button></div><button className="admin-refresh" onClick={() => void refresh()}>Refresh data ↻</button></div>
      {message && <p className="admin-message" role="status">{message}</p>}
      {tab === 'players' ? <section className="admin-records"><div className="admin-record-heading"><span>PLAYER & TEAM NETWORK</span><span>EDIT PROFILE · DISCOVERY · SAFETY</span></div>{players.map((player) => <PlayerEditor key={player.id} player={player} busy={busyId === player.id} onChange={(next) => setPlayers((current) => current.map((row) => row.id === next.id ? next : row))} onSave={() => void savePlayer(player)} />)}{players.length === 0 && <p className="admin-notice">No player or team accounts yet.</p>}</section> : <section className="admin-records"><div className="admin-record-heading"><span>ARENA MODERATION</span><span>EDIT OR REMOVE POSTS</span></div>{posts.map((post) => <PostEditor key={post.id} post={post} busy={busyId === post.id} onChange={(next) => setPosts((current) => current.map((row) => row.id === next.id ? next : row))} onSave={() => void savePost(post)} onRemove={() => void removePost(post)} />)}{posts.length === 0 && <p className="admin-notice">No posts yet.</p>}</section>}
    </>}
  </main>
}

function PlayerEditor({ player, busy, onChange, onSave }: { player: Player; busy: boolean; onChange: (row: Player) => void; onSave: () => void }) {
  const field = (key: keyof Player, value: string) => onChange({ ...player, [key]: value })
  return <article className="admin-player-card"><div className="admin-player-meta"><div className="admin-avatar">{player.displayName.slice(0, 1).toUpperCase() || 'A'}</div><div><strong>{player.displayName || 'Unnamed account'} <small className="account-badge">{player.accountType === 'team' ? 'TEAM' : 'PLAYER'}</small></strong><span>@{player.handle} · {player.id}</span></div><label className="admin-switch"><input type="checkbox" checked={player.isSuspended} onChange={(event) => onChange({ ...player, isSuspended: event.target.checked })} /> Suspended</label></div><div className="admin-fields"><label>DISPLAY NAME<input value={player.displayName} maxLength={100} onChange={(event) => field('displayName', event.target.value)} /></label><label>HEADLINE<input value={player.headline} maxLength={160} onChange={(event) => field('headline', event.target.value)} /></label><label>LOCATION<input value={player.city} maxLength={100} onChange={(event) => field('city', event.target.value)} /></label><label>COUNTRY<input value={player.countryCode} maxLength={2} onChange={(event) => field('countryCode', event.target.value)} /></label><label>VISIBILITY<select value={player.profileVisibility} onChange={(event) => field('profileVisibility', event.target.value)}><option value="public">Public</option><option value="members">Members</option><option value="private">Private</option></select></label><label className="admin-switch"><input type="checkbox" checked={player.isDiscoverable} onChange={(event) => onChange({ ...player, isDiscoverable: event.target.checked })} /> Discoverable</label><label className="admin-wide">BIO<textarea value={player.bio} maxLength={500} onChange={(event) => field('bio', event.target.value)} /></label></div><button className="admin-save" disabled={busy} onClick={onSave}>{busy ? 'Saving…' : `Save ${player.accountType} changes ↗`}</button></article>
}

function PostEditor({ post, busy, onChange, onSave, onRemove }: { post: Post; busy: boolean; onChange: (row: Post) => void; onSave: () => void; onRemove: () => void }) {
  return <article className="admin-post-card"><div className="admin-record-heading"><span>POST / {post.id}</span><span>{post.createdAt?.toLocaleString() ?? 'Date unavailable'} · AUTHOR {post.authorId.slice(0, 8)}…</span></div><textarea aria-label="Post content" value={post.body} maxLength={5000} onChange={(event) => onChange({ ...post, body: event.target.value })} /><div className="admin-post-actions"><select aria-label="Post visibility" value={post.visibility} onChange={(event) => onChange({ ...post, visibility: event.target.value })}><option value="public">Public</option><option value="connections">Connections</option><option value="private">Private</option></select><button className="admin-save" disabled={busy} onClick={onSave}>{busy ? 'Saving…' : 'Save post'}</button><button className="admin-remove" disabled={busy} onClick={onRemove}>Remove post</button></div></article>
}
