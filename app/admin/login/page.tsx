'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { isSignInWithEmailLink, sendSignInLinkToEmail, signInWithEmailLink, signOut } from 'firebase/auth'
import { createAuth, isFirebaseConfigured } from '@/lib/firebase/client'

const ADMIN_EMAIL = 'acadmiasri@gmail.com'
const SETTINGS = { url: 'https://arcanix-next.vercel.app/admin/login', handleCodeInApp: true }

export default function AdminLoginPage() {
  const [email, setEmail] = useState(ADMIN_EMAIL)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const auth = createAuth()
    if (!isSignInWithEmailLink(auth, window.location.href)) return
    const savedEmail = window.localStorage.getItem('arcanix-admin-link-email') || ''
    if (!savedEmail) { setMessage('For security, open this link in the same browser where you requested it.'); return }
    setBusy(true)
    void signInWithEmailLink(auth, savedEmail, window.location.href).then(async (credential) => {
      await credential.user.getIdToken(true)
      if (credential.user.email?.toLowerCase() !== ADMIN_EMAIL || !credential.user.emailVerified) {
        await signOut(auth)
        throw new Error('This verification link is not for the authorized Arcanix administrator.')
      }
      window.localStorage.removeItem('arcanix-admin-link-email')
      window.location.replace('/admin')
    }).catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'The sign-in link is invalid or expired. Request another link.')).finally(() => setBusy(false))
  }, [])

  async function requestLink(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage('')
    if (email.trim().toLowerCase() !== ADMIN_EMAIL) { setMessage('Admin sign-in is only available to the authorized admin email.'); return }
    if (!isFirebaseConfigured()) { setMessage('Admin sign-in is not configured for this deployment.'); return }
    setBusy(true)
    try {
      await sendSignInLinkToEmail(createAuth(), ADMIN_EMAIL, SETTINGS)
      window.localStorage.setItem('arcanix-admin-link-email', ADMIN_EMAIL)
      setMessage(`A passwordless verification link was sent to ${ADMIN_EMAIL}. Open it in this same browser to enter the admin workspace.`)
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not send the admin verification link. Check Firebase email-link sign-in settings.') }
    setBusy(false)
  }

  return <main className="admin-login-page"><form className="admin-login-card" onSubmit={requestLink}><Link href="/" className="brand"><b>A</b> ARCANIX</Link><p className="eyebrow">OWNER ACCESS</p><h1>Admin sign-in.</h1><p>Verify the authorized inbox to open site management. No password is requested on this page.</p><label>ADMIN EMAIL<input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" /></label>{message && <p className="admin-login-message" role="status">{message}</p>}<button className="cta" disabled={busy}>{busy ? 'Please wait…' : 'Email me a secure sign-in link ↗'}</button><Link href="/" className="admin-login-back">Back to Arcanix</Link></form></main>
}
