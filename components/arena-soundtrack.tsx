'use client'

import { useEffect, useRef, useState } from 'react'

export function ArenaSoundtrack() {
  const player = useRef<HTMLAudioElement>(null)
  const [soundOn, setSoundOn] = useState(false)
  const [needsGesture, setNeedsGesture] = useState(false)

  useEffect(() => {
    const audio = player.current
    if (!audio) return
    audio.muted = false
    void audio.play().then(() => {
      setSoundOn(true)
      setNeedsGesture(false)
    }).catch(() => {
      // Browsers block sound until the visitor interacts with the page. Keep the
      // ambience ready and make the one-tap action clear instead of pretending
      // that audible autoplay succeeded.
      audio.muted = true
      void audio.play().catch(() => undefined)
      setSoundOn(false)
      setNeedsGesture(true)
    })
  }, [])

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
      setNeedsGesture(false)
    } catch {
      audio.muted = true
      setSoundOn(false)
    }
  }

  return (
    <aside className="soundtrack-dock" aria-label="Arcanix ambient music">
      <audio ref={player} src="/audio/arcanix-ambient.mp3" autoPlay loop preload="auto" />
      <span className={`soundtrack-bars${soundOn ? ' playing' : ''}`} aria-hidden="true"><i /><i /><i /><i /><i /></span>
      <span className="soundtrack-label">ARENA AMBIENCE</span>
      <button type="button" onClick={() => void toggleSound()} aria-pressed={soundOn} aria-label={soundOn ? 'Mute ambient music' : 'Turn ambient music on'}>
        {soundOn ? 'SOUND ON · MUTE' : needsGesture ? 'TAP FOR SOUND' : 'SOUND OFF · PLAY'}
      </button>
    </aside>
  )
}
