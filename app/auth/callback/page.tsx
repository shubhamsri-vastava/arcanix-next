'use client'

import { useEffect, useState } from 'react'
import { applyActionCode, reload } from 'firebase/auth'
import { useRouter } from 'next/navigation'
import { createAuth } from '@/lib/firebase/client'

export default function AuthCallbackPage() {
  const router = useRouter()
  const [message, setMessage] = useState('Confirming your email…')
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const code = params.get('oobCode'), mode = params.get('mode')
    if (!code) { setMessage('This verification link is invalid or expired.'); return }
    if (mode === 'resetPassword') { router.replace(`/auth/reset-password?oobCode=${encodeURIComponent(code)}`); return }
    if (mode && mode !== 'verifyEmail') { setMessage('This account link is not supported.'); return }
    const auth = createAuth()
    void applyActionCode(auth, code).then(async () => {
      await auth.authStateReady()
      if (auth.currentUser) {
        await reload(auth.currentUser)
        if (auth.currentUser.emailVerified) await auth.currentUser.getIdToken(true)
      }
      router.replace('/?auth=confirmed')
    }).catch(() => setMessage('This verification link is invalid or expired. Request a new email and try again.'))
  }, [router])
  return <main className="reset-page"><section className="reset-card"><p className="eyebrow">ARCANIX ACCOUNT SECURITY</p><h1>Email verification</h1><p role="status">{message}</p><a href="/?auth=login">Return to Arcanix</a></section></main>
}
