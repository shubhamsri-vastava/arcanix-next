'use client'

import { useEffect } from 'react'

export function ArenaMotion() {
  useEffect(() => {
    const root = document.documentElement
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const pointerFine = window.matchMedia('(pointer: fine)').matches
    let frame = 0
    let x = -300
    let y = -300

    const moveAura = () => {
      frame = 0
      root.style.setProperty('--cursor-x', `${x}px`)
      root.style.setProperty('--cursor-y', `${y}px`)
    }
    const onPointerMove = (event: PointerEvent) => {
      x = event.clientX
      y = event.clientY
      if (!frame) frame = window.requestAnimationFrame(moveAura)
    }

    let observer: IntersectionObserver | undefined
    if (!reduceMotion && 'IntersectionObserver' in window) {
      const targets = document.querySelectorAll<HTMLElement>(
        'main > section, .hero-card, .section, .arena-post, .talent-card, .founder, .features article, .tryouts article, .impact',
      )
      if (targets.length) {
        observer = new IntersectionObserver((entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue
            entry.target.classList.add('arcanix-in-view')
            observer?.unobserve(entry.target)
          }
        }, { threshold: 0.12, rootMargin: '0px 0px -36px 0px' })
        targets.forEach((element, index) => {
          element.classList.add('arcanix-reveal')
          element.style.setProperty('--reveal-delay', `${Math.min(index % 4, 3) * 65}ms`)
          observer?.observe(element)
        })
        root.classList.add('arcanix-motion-ready')
      }
    }

    if (pointerFine && !reduceMotion) {
      window.addEventListener('pointermove', onPointerMove, { passive: true })
      root.classList.add('arcanix-pointer-ready')
    }
    return () => {
      observer?.disconnect()
      window.removeEventListener('pointermove', onPointerMove)
      if (frame) window.cancelAnimationFrame(frame)
      root.classList.remove('arcanix-motion-ready', 'arcanix-pointer-ready')
      root.style.removeProperty('--cursor-x')
      root.style.removeProperty('--cursor-y')
    }
  }, [])

  return <span className="arcanix-cursor-aura" aria-hidden="true" />
}
