'use client'

import { useRef, useState } from 'react'

export function ArenaSoundtrack() {
  const player = useRef<HTMLAudioElement>(null)
  const [soundOn, setSoundOn] = useState(false)

  async function toggleSound() {
    const audio = player.current
    if (!audio) return
    if (soundOn) {
      audio.muted = true
      setSoundOn(false)
      return
    }
    audio.muted = false
    try {
      await audio.play()
      setSoundOn(true)
    } catch {
      audio.muted = true
      setSoundOn(false)
    }
  }

  return (
    <aside className="soundtrack-dock" aria-label="Arcanix ambient music">
      <audio ref={player} src="/audio/arcanix-ambient.mp3" autoPlay muted loop preload="auto" />
      <span className={`soundtrack-bars${soundOn ? ' playing' : ''}`} aria-hidden="true"><i /><i /><i /><i /><i /></span>
      <span className="soundtrack-label">ARENA AMBIENCE</span>
      <button type="button" onClick={() => void toggleSound()} aria-pressed={soundOn} aria-label={soundOn ? 'Mute ambient music' : 'Turn ambient music on'}>
        {soundOn ? 'SOUND ON · MUTE' : 'SOUND OFF · PLAY'}
      </button>
    </aside>
  )
}
