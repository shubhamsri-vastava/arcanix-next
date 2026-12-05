'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { onAuthStateChanged, reload, type User } from 'firebase/auth'
import { createAuth, isFirebaseConfigured } from '@/lib/firebase/client'
import { loadDirectory } from '@/lib/firebase/data'

type Account = Awaited<ReturnType<typeof loadDirectory>>[number]
type Filter = 'players' | 'teams' | 'all' | 'open'

const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'A'
const gameMark = (game: string) => game.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 2) || 'GG'

export function PlayerDirectory() {
  const [user, setUser] = useState<User | null>(null)
  const [rows, setRows] = useState<Account[]>([])
  const [filter, setFilter] = useState<Filter>('players')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState('')

  useEffect(() => {
    if (!isFirebaseConfigured()) { setLoading(false); setStatus('Player discovery is unavailable right now.'); return }
    let active = true
    const unsubscribe = onAuthStateChanged(createAuth(), async (account) => {
      setUser(account); setRows([]); setLoading(true); setStatus('')
      if (!account?.emailVerified) { setLoading(false); return }
      try { const found = await loadDirectory(account.uid); if (active) setRows(found) }
      catch { if (active) setStatus('Profiles could not load. Check your connection and retry.') }
      if (active) setLoading(false)
    })
    return () => { active = false; unsubscribe() }
  }, [])

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase()
    return rows.filter((account) => {
      const typeMatches = filter === 'all' || (filter === 'players' && account.accountType === 'player') || (filter === 'teams' && account.accountType === 'team') || (filter === 'open' && account.accountType === 'player' && account.availability !== 'not_looking')
      const textMatches = !query || [account.displayName, account.handle, account.headline, account.city, account.countryCode, account.game, ...account.roles].some((value) => value?.toLowerCase().includes(query))
      return typeMatches && textMatches
    })
  }, [rows, filter, search])

  async function refreshVerification() {
    if (!user) return
    setLoading(true); setStatus('')
    try {
      await reload(user)
      if (!user.emailVerified) { setStatus('Email not verified yet. Open the link we sent, then try again.'); setLoading(false); return }
      await user.getIdToken(true)
      setRows(await loadDirectory(user.uid)); setStatus('Player network loaded.')
    } catch { setStatus('Could not load profiles yet. Try again.') }
    setLoading(false)
  }

  return <main className="directory-page">
    <header className="directory-topbar"><Link className="brand" href="/"><b>A</b> ARCANIX</Link><nav><Link href="/players">Players</Link><Link href="/recruitment">Recruitment</Link><Link href="/messages">Messages</Link></nav><Link className="directory-home" href="/">Back to arena ↗</Link></header>
    <section className="directory-hero"><div><p className="eyebrow">PLAYER + TEAM DISCOVERY</p><h1>Find your <em>next teammate.</em></h1><p>Search real profiles by name, game, role, or location. Open a card to see skills, experience, and contact options.</p><div className="directory-hero-actions"><span>01 / SEARCH A GAME</span><span>02 / OPEN A PROFILE</span><span>03 / MESSAGE OR INVITE</span></div></div><div className="directory-hero-art" aria-hidden="true"><div className="directory-art-star">✳</div><div className="directory-art-ring" /><span className="directory-art-title">FIND<br />YOUR<br /><i>FIVE</i></span><small>SCOUTING NETWORK / ARCANIX</small></div></section>

    {!user ? <section className="directory-gate"><strong>Sign in and verify your email to browse player profiles.</strong><p>Verified profiles are searchable. Players can make their listing public from My profile.</p><Link className="cta" href="/?auth=login">Sign in to browse ↗</Link></section> : !user.emailVerified ? <section className="directory-gate"><strong>Verify your email before browsing profiles.</strong><p>Open the link in your inbox, return here, then refresh verification.</p><button className="cta" onClick={() => void refreshVerification()}>I’ve verified — show profiles ↗</button></section> : <>
      <section className="directory-controls"><div><p className="eyebrow">DISCOVERY BOARD</p><h2>Browse profiles</h2></div><span className="directory-result-count">{visible.length} {visible.length === 1 ? 'PROFILE' : 'PROFILES'}</span><label className="directory-search"><span aria-hidden="true">⌕</span><span className="sr-only">Search by player, game, role, or city</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search player, game, role, or city" /></label><div className="directory-filter-tabs" role="tablist" aria-label="Filter profiles">{([['players', 'Players'], ['open', 'Open to offers'], ['teams', 'Teams'], ['all', 'Everyone']] as [Filter, string][]).map(([key, label]) => <button type="button" key={key} role="tab" aria-selected={filter === key} className={filter === key ? 'selected' : ''} onClick={() => setFilter(key)}>{label}</button>)}</div></section>
      {loading ? <section className="directory-loading" role="status">Loading profiles…</section> : status && !rows.length ? <section className="directory-loading" role="status">{status}<button className="link" onClick={() => void refreshVerification()}>Try again ↗</button></section> : visible.length ? <section className="scout-grid">{visible.map((account, index) => <article className="scout-card" key={account.id}>
        <div className={`scout-art scout-art-${index % 5}`}><small>{account.accountType === 'team' ? 'TEAM CARD' : 'PLAYER CARD'} / {String(index + 1).padStart(2, '0')}</small><strong>{gameMark(account.game)}</strong><span>{account.game || 'CHOOSE YOUR GAME'}</span></div>
        <div className="scout-profile-head"><div className={`scout-avatar scout-avatar-${index % 4}`}>{initials(account.displayName)}</div><span className={`scout-type ${account.accountType}`}>{account.accountType === 'team' ? 'TEAM' : 'PLAYER'}</span>{account.accountType === 'player' && <span className={`scout-openness ${account.availability}`}>{account.availability === 'open' ? 'OPEN TO OFFERS' : account.availability === 'limited' ? 'LIMITED' : 'NOT LOOKING'}</span>}</div>
        <h3>{account.displayName}</h3><p className="scout-handle">@{account.handle}</p><p className="scout-headline">{account.headline || [account.game, ...account.roles].filter(Boolean).join(' · ') || (account.accountType === 'team' ? 'Esports team' : 'Player profile')}</p>
        <div className="scout-tags">{account.game && <span>{account.game}</span>}{account.roles.slice(0, 2).map((role) => <span key={role}>{role}</span>)}</div>
        <p className="scout-location">{[account.city, account.countryCode].filter(Boolean).join(', ') || 'Location not listed'}</p>
        <div className="scout-actions"><Link className="cta" href={`/players/${encodeURIComponent(account.handle)}`}>View profile ↗</Link><Link className="scout-message" href={`/messages?with=${encodeURIComponent(account.id)}`}>Message</Link></div>
      </article>)}</section> : <section className="directory-empty"><span>◉</span><h2>No profiles match this search.</h2><p>Change the game or role in search, or switch the profile filter.</p><button className="link" onClick={() => { setSearch(''); setFilter('all') }}>Show everyone ↗</button></section>}
    </>}
    {status && rows.length > 0 && <p className="directory-toast" role="status">{status}</p>}
  </main>
}
