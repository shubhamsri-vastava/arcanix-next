'use client'

import { useEffect, useRef, useState } from 'react'

export function ArenaSoundtrack() {
  const player = useRef<HTMLAudioElement>(null)
  const [soundOn, setSoundOn] = useState(false)
  const [needsGesture, setNeedsGesture] = useState(false)

  useEffect(() => {
    const audio = player.current
    if (!audio) return
    audio.volume = 0.18
    let disposed = false
    let audible = false

    const removeGestureListeners = () => {
      window.removeEventListener('pointerdown', resumeOnGesture, true)
      window.removeEventListener('keydown', resumeOnGesture, true)
    }

    const resumeOnGesture = () => {
      if (audible || disposed) return
      audio.muted = false
      void audio.play().then(() => {
        audible = true
        setSoundOn(true)
        setNeedsGesture(false)
        removeGestureListeners()
      }).catch(() => {
        audio.muted = true
        void audio.play().catch(() => undefined)
        setSoundOn(false)
        setNeedsGesture(true)
      })
    }

    window.addEventListener('pointerdown', resumeOnGesture, true)
    window.addEventListener('keydown', resumeOnGesture, true)
    audio.muted = false
    void audio.play().then(() => {
      audible = true
      setSoundOn(true)
      setNeedsGesture(false)
      removeGestureListeners()
    }).catch(() => {
      // Browsers block sound until the visitor interacts with the page. Keep the
      // ambience playing silently, then turn sound on from the visitor's first
      // normal interaction instead of requiring a separate music-button tap.
      audio.muted = true
      void audio.play().catch(() => undefined)
      setSoundOn(false)
      setNeedsGesture(true)
    })
    return () => {
      disposed = true
      removeGestureListeners()
    }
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
        {soundOn ? 'SOUND ON · MUTE' : needsGesture ? 'AUTO SOUND READY' : 'SOUND OFF · PLAY'}
      </button>
    </aside>
  )
}
