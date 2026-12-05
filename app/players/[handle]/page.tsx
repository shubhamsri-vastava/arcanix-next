'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import { doc, getDoc } from 'firebase/firestore'
import { createAuth, createDb, isFirebaseConfigured } from '@/lib/firebase/client'
import { loadPlayer, type PlayerData } from '@/lib/firebase/data'

export default function PlayerPage({ params }: { params: Promise<{ handle: string }> }) {
  const [handle, setHandle] = useState('')
  const [player, setPlayer] = useState<PlayerData | null>(null)
  const [message, setMessage] = useState('Loading player profile…')
  useEffect(() => { void params.then((value) => setHandle(value.handle.toLowerCase())) }, [params])
  useEffect(() => {
    if (!handle || !isFirebaseConfigured()) return
    const unsubscribe = onAuthStateChanged(createAuth(), async (user) => {
      if (!user?.emailVerified) { setMessage('Sign in to view player profiles.'); return }
      try {
        const match = await getDoc(doc(createDb(), 'usernames', handle))
        if (!match.exists()) { setMessage('This player profile is unavailable.'); return }
        const result = await loadPlayer(match.data().uid)
        if (!result || (!result.isDiscoverable && result.id !== user.uid)) { setMessage('This player profile is unavailable.'); return }
        setPlayer(result); setMessage('')
      } catch { setMessage('Sign in to view player profiles.') }
    })
    return unsubscribe
  }, [handle])
  return <main className="reset-page"><article className="reset-card">{player ? <><p className="eyebrow">ARCANIX {player.accountType === 'team' ? 'TEAM PROFILE' : 'PLAYER CARD'}</p><h1>{player.displayName}</h1><p>@{player.handle} · {[player.city, player.countryCode].filter(Boolean).join(', ') || 'Location not listed'}</p><p>{player.headline || (player.accountType === 'team' ? 'Esports team' : 'Esports player')} · {player.primaryGameId || 'Game not listed'} · {player.primaryRole || (player.accountType === 'team' ? 'Roster recruiting' : 'Role not listed')} · {player.rankLabel || (player.accountType === 'team' ? 'Open to players' : 'Rank not listed')}</p>{player.bio && <p>{player.bio}</p>}<h2>{player.accountType === 'team' ? 'Games and open roster roles' : 'Games and roles'}</h2>{player.skills.map((skill) => <p key={skill.id}>{skill.gameId} · {skill.roleName} · {skill.rankLabel || (player.accountType === 'team' ? 'Recruiting' : 'Rank not listed')}</p>)}<h2>{player.accountType === 'team' ? 'Team achievements' : 'Achievements'}</h2>{player.achievements.map((item) => <p key={item.id}>{item.title} · {[item.issuer, item.placement, item.achievedOn].filter(Boolean).join(' · ')}</p>)}<h2>{player.accountType === 'team' ? 'Roster history' : 'Team experience'}</h2>{player.experience.map((item) => <p key={item.id}>{item.title}{item.teamName ? ` · ${item.teamName}` : ''} · {item.description}</p>)}</> : <p className="status-block">{message}</p>}<Link href="/">Back to Arcanix</Link></article></main>
}
