'use client'

import { useRef, useState } from 'react'

const TRACK_ID = 'hYvK824FQK8'

export function ArenaSoundtrack() {
  const player = useRef<HTMLIFrameElement>(null)
  const [soundOn, setSoundOn] = useState(false)

  function toggleSound() {
    const command = soundOn ? 'mute' : 'unMute'
    player.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: command, args: [] }), 'https://www.youtube-nocookie.com')
    player.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: [] }), 'https://www.youtube-nocookie.com')
    setSoundOn(!soundOn)
  }

  return (
    <aside className="soundtrack-dock" aria-label="Arcanix soundtrack">
      <div className="soundtrack-heading">
        <span className="soundtrack-live"><i /> ARENA SOUNDTRACK</span>
        <button type="button" onClick={toggleSound} aria-pressed={soundOn}>
          {soundOn ? '♫ SOUND ON' : '♫ ENABLE SOUND'}
        </button>
      </div>
      <iframe
        ref={player}
        title="Starting From Zero by Justice featuring Michael McDonald, official video"
        src={`https://www.youtube-nocookie.com/embed/${TRACK_ID}?autoplay=1&mute=1&controls=1&playsinline=1&enablejsapi=1&loop=1&playlist=${TRACK_ID}&rel=0`}
        allow="autoplay; encrypted-media; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
      />
      <p>Starting From Zero · Justice ft. Michael McDonald</p>
    </aside>
  )
}
