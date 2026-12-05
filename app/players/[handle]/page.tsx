'use client'

import Link from 'next/link'
import { useEffect, useState, type FormEvent } from 'react'
import { onAuthStateChanged, type User } from 'firebase/auth'
import { doc, getDoc } from 'firebase/firestore'
import { createAuth, createDb, isFirebaseConfigured } from '@/lib/firebase/client'
import { loadPlayer, sendRecruitmentRequest, type PlayerData } from '@/lib/firebase/data'

const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'A'

export default function PlayerPage({ params }: { params: Promise<{ handle: string }> }) {
  const [handle, setHandle] = useState('')
  const [player, setPlayer] = useState<PlayerData | null>(null)
  const [viewer, setViewer] = useState<PlayerData | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [message, setMessage] = useState('Loading player profile…')
  const [requestMessage, setRequestMessage] = useState('')
  const [requestGame, setRequestGame] = useState('')
  const [requestRole, setRequestRole] = useState('')
  const [requestNote, setRequestNote] = useState('')
  const [requestBusy, setRequestBusy] = useState(false)
  const [feedback, setFeedback] = useState('')

  useEffect(() => { void params.then((value) => setHandle(value.handle.toLowerCase())) }, [params])

  useEffect(() => {
    if (!handle || !isFirebaseConfigured()) return
    let active = true
    const unsubscribe = onAuthStateChanged(createAuth(), async (account) => {
      if (!active) return
      setUser(account)
      if (!account?.emailVerified) { setViewer(null); setPlayer(null); setMessage('Sign in with a verified Arcanix account to view player profiles.'); return }
      try {
        const match = await getDoc(doc(createDb(), 'usernames', handle))
        if (!match.exists()) { setMessage('This player profile is unavailable.'); return }
        const [result, signedInProfile] = await Promise.all([loadPlayer(match.data().uid), loadPlayer(account.uid)])
        if (!active) return
        if (!result || (!result.isDiscoverable && result.id !== account.uid)) { setMessage('This player profile is unavailable.'); return }
        setPlayer(result); setViewer(signedInProfile); setRequestGame(result.primaryGameId || signedInProfile?.primaryGameId || ''); setRequestRole(result.primaryRole || ''); setMessage('')
      } catch { if (active) setMessage('This profile could not load. Check your connection and try again.') }
    })
    return () => { active = false; unsubscribe() }
  }, [handle])

  async function sendInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user?.emailVerified || !viewer || viewer.accountType !== 'team' || !player) return
    const note = requestNote.trim()
    if (!note || note.length > 1000) { setFeedback('Add a short introduction for the player, up to 1,000 characters.'); return }
    setRequestBusy(true); setFeedback('')
    try {
      await sendRecruitmentRequest({ teamId: viewer.id, teamName: viewer.displayName, teamHandle: viewer.handle, playerId: player.id, playerName: player.displayName, playerHandle: player.handle, game: requestGame.trim(), role: requestRole.trim(), message: note })
      setFeedback('Recruitment request sent. You can follow its status in Recruitment.')
      setRequestNote('')
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'The request could not be sent. Try again.')
    }
    setRequestBusy(false)
  }

  async function shareProfile() {
    if (!player) return
    const url = `${window.location.origin}/players/${encodeURIComponent(player.handle)}`
    try {
      if (navigator.share) await navigator.share({ title: `${player.displayName} · Arcanix`, text: 'Player listing on Arcanix', url })
      else { await navigator.clipboard.writeText(url); setFeedback('Player listing link copied. Share it with teams.') }
    } catch {
      try { await navigator.clipboard.writeText(url); setFeedback('Player listing link copied. Share it with teams.') }
      catch { setFeedback('Could not copy the listing link in this browser.') }
    }
  }

  return <main className="player-page">
    <Link className="player-back" href="/#talent">← Back to player network</Link>
    <article className="player-profile-card recruit-profile-card">
      {player ? <>
        <div className="cover recruit-cover"><span>ARCANIX SCOUTING NETWORK / PLAYER CARD</span><div className="recruit-cover-orbit">{player.primaryGameId || 'PLAYER'}</div></div>
        <div className="recruit-identity"><div className="recruit-avatar">{initials(player.displayName)}</div><div><p className="eyebrow">{player.accountType === 'team' ? 'TEAM PROFILE' : 'PLAYER PROFILE'}</p><h1>{player.displayName}</h1><p className="player-handle">@{player.handle} · {[player.city, player.countryCode].filter(Boolean).join(', ') || 'Location not listed'}</p></div></div>
        <p className="recruit-headline">{player.headline || (player.accountType === 'team' ? 'Esports team' : 'Esports player')}</p>
        <div className="recruit-badges"><span>{player.primaryGameId || 'GAME NOT LISTED'}</span><span>{player.primaryRole || (player.accountType === 'team' ? 'OPEN ROSTER' : 'ROLE NOT LISTED')}</span><span>{player.rankLabel || (player.accountType === 'team' ? 'RECRUITING' : 'RANK NOT LISTED')}</span>{player.accountType === 'player' && <strong className={`opportunity-badge ${player.availability}`}>{player.availability === 'open' ? '✦ OPEN TO OPPORTUNITIES' : player.availability === 'limited' ? '◌ LIMITED AVAILABILITY' : 'NOT LOOKING'}</strong>}</div>
        {player.bio && <p className="player-bio">{player.bio}</p>}

        {player.accountType === 'player' && user?.uid === player.id && <div className="listing-share-card"><div><strong>Your player listing is ready to share.</strong><p>Keep discovery on and set availability to “Open to opportunities” so teams can find you.</p></div><button className="cta" type="button" onClick={() => void shareProfile()}>Share player listing ↗</button></div>}

        {viewer?.accountType === 'team' && player.accountType === 'player' && player.availability !== 'not_looking' && user?.uid !== player.id && <form className="recruitment-invite" onSubmit={(event) => void sendInvite(event)}>
          <div className="recruitment-invite-heading"><span>TEAM → PLAYER</span><h2>Invite {player.displayName} to your roster.</h2><p>Send a private recruitment request with the game, role, and a short note.</p></div>
          <div className="recruitment-fields"><label>GAME<input maxLength={100} value={requestGame} onChange={(event) => setRequestGame(event.target.value)} placeholder="Valorant, Dota 2…" /></label><label>ROLE / ROSTER SPOT<input maxLength={100} value={requestRole} onChange={(event) => setRequestRole(event.target.value)} placeholder="IGL, duelist, support…" /></label></div>
          <label className="recruitment-note">INTRODUCTION<textarea maxLength={1000} required value={requestNote} onChange={(event) => setRequestNote(event.target.value)} placeholder={`Tell ${player.displayName} why your team wants to connect…`} /></label>
          <div className="recruitment-submit"><span>Only you and this player can see this request.</span><button className="cta" disabled={requestBusy || !requestNote.trim()}>{requestBusy ? 'Sending…' : 'Send recruitment request ↗'}</button></div>
          {feedback && <p className="recruit-feedback" role="status">{feedback}</p>}
        </form>}

        <section className="public-profile-section"><h2>{player.accountType === 'team' ? 'Games and open roster roles' : 'Games and roles'}</h2>{player.skills.length ? player.skills.map((skill) => <article key={skill.id}><strong>{skill.gameId} · {skill.roleName}</strong><p>{skill.rankLabel || (player.accountType === 'team' ? 'Recruiting' : 'Rank not listed')}{skill.yearsExperience ? ` · ${skill.yearsExperience} years` : ''}</p></article>) : <p>No game roles have been added yet.</p>}</section>
        <section className="public-profile-section"><h2>{player.accountType === 'team' ? 'Team achievements' : 'Achievements'}</h2>{player.achievements.map((item) => <article key={item.id}><strong>{item.title}</strong><p>{[item.issuer, item.placement, item.achievedOn].filter(Boolean).join(' · ')}</p></article>)}{!player.achievements.length && <p>No achievements listed yet.</p>}</section>
        <section className="public-profile-section"><h2>{player.accountType === 'team' ? 'Roster history' : 'Team experience'}</h2>{player.experience.map((item) => <article key={item.id}><strong>{item.title}{item.teamName ? ` · ${item.teamName}` : ''}</strong><p>{item.description}{item.isCurrent ? ' · Current' : ''}</p></article>)}{!player.experience.length && <p>No team history listed yet.</p>}</section>
      </> : <p className="status-block">{message}</p>}
      {feedback && !(viewer?.accountType === 'team' && player?.accountType === 'player') && <p className="recruit-feedback" role="status">{feedback}</p>}
      {player && <Link className="player-back" href="/recruitment">Open recruitment inbox ↗</Link>}
    </article>
  </main>
}
