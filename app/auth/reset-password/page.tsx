'use client'

import Link from 'next/link'
import { FormEvent, useEffect, useState } from 'react'
import { confirmPasswordReset, verifyPasswordResetCode } from 'firebase/auth'
import { createAuth, isFirebaseConfigured } from '@/lib/firebase/client'

export default function ResetPasswordPage() {
  const [ready, setReady] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [updated, setUpdated] = useState(false)
  const [code, setCode] = useState('')
  useEffect(() => {
    const oobCode = new URLSearchParams(window.location.search).get('oobCode')
    if (!isFirebaseConfigured()) { setReady(true); setMessage('Password reset is temporarily unavailable. Please try again later.'); return }
    if (!oobCode) { setReady(true); setMessage('This reset link is invalid or expired. Request a fresh reset email.'); return }
    setCode(oobCode)
    void verifyPasswordResetCode(createAuth(), oobCode).then(() => setReady(true)).catch(() => { setReady(true); setMessage('This reset link is invalid or expired. Request a fresh reset email.') })
  }, [])
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage('')
    const values = new FormData(event.currentTarget), password = String(values.get('password') ?? ''), confirmation = String(values.get('confirmation') ?? '')
    if (password.length < 8 || password.length > 72) { setMessage('Use a password between 8 and 72 characters.'); return }
    if (password !== confirmation) { setMessage('The passwords do not match.'); return }
    setBusy(true)
    try { await confirmPasswordReset(createAuth(), code, password); setUpdated(true); setMessage('Password updated successfully.') }
    catch { setMessage('The password could not be updated. Request a fresh reset link and try again.') }
    setBusy(false)
  }
  return <main className="reset-page"><form className="reset-card" onSubmit={save}><p className="eyebrow">ARCANIX ACCOUNT SECURITY</p><h1>Choose a new password.</h1>{!ready ? <p className="status-block">Checking your password reset link…</p> : updated ? <p className="message success" role="status">{message}</p> : message ? <p className="message" role="status">{message}</p> : <><label>NEW PASSWORD<input name="password" type="password" minLength={8} maxLength={72} autoComplete="new-password" required /></label><label>CONFIRM PASSWORD<input name="confirmation" type="password" minLength={8} maxLength={72} autoComplete="new-password" required /></label><button className="cta" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button></>}<Link href="/?auth=login">Return to sign in</Link><Link href="/?auth=recovery">Request a fresh reset email</Link></form></main>
}
