'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { onAuthStateChanged, reload, type User } from 'firebase/auth'
import { createAuth, isFirebaseConfigured } from '@/lib/firebase/client'
import { loadPlayer, respondToRecruitmentRequest, watchRecruitmentRequests, type PlayerData, type RecruitmentRequest } from '@/lib/firebase/data'

const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'A'

export function RecruitmentWorkspace() {
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<PlayerData | null>(null)
  const [requests, setRequests] = useState<RecruitmentRequest[]>([])
  const [checking, setChecking] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [status, setStatus] = useState('')

  useEffect(() => {
    if (!isFirebaseConfigured()) { setChecking(false); setStatus('Recruitment is unavailable in this deployment.'); return }
    let active = true
    let unsubscribeRequests: (() => void) | undefined
    const unsubscribeAuth = onAuthStateChanged(createAuth(), async (account) => {
      unsubscribeRequests?.(); unsubscribeRequests = undefined
      setUser(account); setProfile(null); setRequests([]); setChecking(true); setStatus('')
      if (!account?.emailVerified) { setChecking(false); return }
      try {
        const member = await loadPlayer(account.uid)
        if (!active) return
        if (!member) { setChecking(false); setStatus('Finish creating your player or team profile to use recruitment.'); return }
        setProfile(member)
        unsubscribeRequests = watchRecruitmentRequests(account.uid, member.accountType, setRequests, () => setStatus('Recruitment requests could not load. Try again shortly.'))
      } catch { if (active) setStatus('Could not load your recruitment profile. Refresh and try again.') }
      if (active) setChecking(false)
    })
    return () => { active = false; unsubscribeRequests?.(); unsubscribeAuth() }
  }, [])

  async function respond(request: RecruitmentRequest, decision: 'accepted' | 'declined') {
    if (!user?.emailVerified || profile?.accountType !== 'player') return
    setBusyId(request.id); setStatus('')
    try {
      await respondToRecruitmentRequest(request.id, decision)
      setStatus(decision === 'accepted' ? `You accepted ${request.teamName}’s invitation. They’ll see the update in their recruitment inbox.` : `You passed on ${request.teamName}’s invitation.`)
    } catch { setStatus('Your response could not be saved. Refresh and try again.') }
    setBusyId('')
  }

  async function refreshVerification() {
    if (!user) return
    setChecking(true)
    try { await reload(user); if (!user.emailVerified) { setStatus('The verification is not active yet. Open the email link, then try again.'); setChecking(false); return } await user.getIdToken(true); setUser(user); window.location.reload() }
    catch { setStatus('Could not refresh your account yet. Please try again.') }
    setChecking(false)
  }

  const isTeam = profile?.accountType === 'team'
  const emptyTitle = isTeam ? 'Your next roster move starts here.' : 'Your next team could be one message away.'

  return <main className="recruitment-page">
    <header className="recruitment-topbar"><Link className="brand" href="/"><b>A</b> ARCANIX</Link><nav><Link href="/#talent">Discover</Link><Link href="/#feed">Arena feed</Link><Link href="/messages">Messages</Link></nav><Link className="recruitment-back" href="/">Back to arena ↗</Link></header>
    <section className="recruitment-hero"><div><p className="eyebrow">ROSTER MOVES / PLAYER OPPORTUNITIES</p><h1>Make the <em>next move.</em></h1><p>Real recruitment requests, directly between verified teams and players. Keep the conversation clear, private, and about the game.</p><div className="recruitment-hero-actions"><span><i /> PRIVATE REQUESTS</span><span>PLAYER ↔ TEAM</span><span>LIVE STATUS</span></div></div><div className="recruitment-game-art" aria-label="Stylized esports game art"><div className="art-sun" /><div className="art-ring" /><span className="art-mark">A</span><div className="art-caption"><small>ARENA / RECRUITMENT</small><strong>{isTeam ? 'BUILD THE LINEUP' : 'YOUR NEXT TEAM'}</strong><span>GAME · SKILL · OPPORTUNITY</span></div><div className="art-scanline" /></div></section>

    {checking ? <section className="recruitment-state">Loading your recruitment board…</section> : !user ? <section className="recruitment-state recruitment-gate"><p className="eyebrow">PLAYER NETWORK ACCESS</p><h2>Sign in to see recruitment activity.</h2><p>Verified players receive team invitations here. Team accounts can track every player request they send.</p><Link className="cta" href="/?auth=login">Sign in ↗</Link></section> : !user.emailVerified ? <section className="recruitment-state recruitment-gate"><p className="eyebrow">VERIFY YOUR ACCOUNT</p><h2>Open the roster board after verification.</h2><p>Verify your email to send or respond to recruitment requests.</p><button className="cta" onClick={() => void refreshVerification()}>I’ve verified — continue ↗</button></section> : !profile ? <section className="recruitment-state">{status || 'Create your player or team profile to get started.'}</section> : <>
      <section className="recruitment-board-heading"><div><p className="eyebrow">{isTeam ? 'SENT BY YOUR TEAM' : 'SENT TO YOUR PROFILE'}</p><h2>{isTeam ? 'Recruitment outbox' : 'Team invitations'}</h2><p>{isTeam ? 'Track roster invitations and follow up with the players who fit your game.' : 'Review direct invitations from teams recruiting for your game.'}</p></div><div className="recruitment-count"><strong>{requests.length.toString().padStart(2, '0')}</strong><span>{isTeam ? 'REQUESTS SENT' : 'INVITATIONS'}</span></div></section>
      {requests.length ? <section className="recruitment-list">{requests.map((request, index) => {
        const counterpartName = isTeam ? request.playerName : request.teamName
        const counterpartHandle = isTeam ? request.playerHandle : request.teamHandle
        return <article className="recruitment-card" key={request.id}>
          <div className={`recruitment-game-tile tile-${index % 4}`}><small>{request.game || 'ESPORTS'}</small><strong>{(request.game || 'AR').slice(0, 2).toUpperCase()}</strong><span>ROSTER<br />SIGNAL</span></div>
          <div className="recruitment-card-body"><div className="recruitment-card-meta"><span>{isTeam ? 'TEAM → PLAYER' : 'PLAYER ← TEAM'}</span><time>{request.createdAt?.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) ?? 'Just now'}</time></div><h3>{counterpartName}</h3><p className="recruitment-handle">@{counterpartHandle || 'arcanix-member'} · {request.game || 'Game flexible'}{request.role ? ` · ${request.role}` : ''}</p><blockquote>{request.message}</blockquote><div className="recruitment-card-bottom"><span className={`request-status ${request.status}`}><i />{request.status.toUpperCase()}</span><div className="recruitment-card-actions"><Link href={`/players/${encodeURIComponent(counterpartHandle)}`}>View profile ↗</Link>{isTeam ? request.status === 'accepted' && <Link href={`/messages?with=${encodeURIComponent(request.playerId)}`}>Message player ↗</Link> : request.status === 'pending' && <><button disabled={busyId === request.id} onClick={() => void respond(request, 'declined')}>Pass</button><button className="accept-request" disabled={busyId === request.id} onClick={() => void respond(request, 'accepted')}>{busyId === request.id ? 'Saving…' : 'Accept invitation ↗'}</button></>}</div></div></div>
        </article>
      })}</section> : <section className="recruitment-empty"><div className="empty-rune">✦</div><p className="eyebrow">NO ACTIVE REQUESTS</p><h2>{emptyTitle}</h2><p>{isTeam ? 'Open a player card in discovery and send a personal roster invitation. Your requests will show up here.' : 'Set your profile to Open to opportunities, keep your listing public, and share your player card with teams.'}</p><Link className="cta" href={isTeam ? '/#talent' : '/#talent'}>{isTeam ? 'Scout players ↗' : 'Find teams and players ↗'}</Link></section>}
    </>}
    {status && <p className="recruitment-toast" role="status">{status}</p>}
  </main>
}
