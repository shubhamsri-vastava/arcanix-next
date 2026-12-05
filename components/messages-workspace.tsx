'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { onAuthStateChanged, reload, type User } from 'firebase/auth'
import { doc, getDoc } from 'firebase/firestore'
import { createAuth, createDb, isFirebaseConfigured } from '@/lib/firebase/client'
import { openConversation, sendDirectMessage, watchConversations, watchMessages, type Conversation, type DirectMessage } from '@/lib/firebase/messages'

type Contact = { name: string; handle: string; accountType: 'player' | 'team' }
const fallbackContact: Contact = { name: 'Arcanix member', handle: '', accountType: 'player' }
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'A'

export function MessagesWorkspace() {
  const [user, setUser] = useState<User | null>(null)
  const [checking, setChecking] = useState(true)
  const [threads, setThreads] = useState<Conversation[]>([])
  const [contacts, setContacts] = useState<Record<string, Contact>>({})
  const contactsRef = useRef<Record<string, Contact>>({})
  const [activeId, setActiveId] = useState('')
  const [messages, setMessages] = useState<DirectMessage[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')

  useEffect(() => {
    if (!isFirebaseConfigured()) { setChecking(false); setStatus('Arcanix accounts are unavailable for this deployment.'); return }
    return onAuthStateChanged(createAuth(), (account) => {
      setThreads([]); setContacts({}); contactsRef.current = {}; setActiveId(''); setMessages([]); setStatus('')
      setUser(account); setChecking(false)
    })
  }, [])

  const rememberContact = useCallback(async (uid: string) => {
    try {
      const snapshot = await getDoc(doc(createDb(), 'users', uid))
      if (snapshot.exists()) {
        const data = snapshot.data()
        const contact = { name: String(data.displayName || 'Arcanix member'), handle: String(data.handle || ''), accountType: data.accountType === 'team' ? 'team' as const : 'player' as const }
        contactsRef.current[uid] = contact
        setContacts((current) => ({ ...current, [uid]: contact }))
        return
      }
    } catch { /* A private profile can still retain its existing chat history. */ }
    const contact = contactsRef.current[uid] ?? fallbackContact
    contactsRef.current[uid] = contact
    setContacts((current) => ({ ...current, [uid]: contact }))
  }, [])

  useEffect(() => {
    if (!user?.emailVerified) { setThreads([]); return }
    return watchConversations(user.uid, (rows) => {
      setThreads(rows)
      rows.forEach((row) => { if (row.otherUid && !contactsRef.current[row.otherUid]) void rememberContact(row.otherUid) })
    }, () => setStatus('Your inbox could not load. Check your connection and try again.'))
  }, [user?.uid, user?.emailVerified, rememberContact])

  useEffect(() => {
    if (!user?.emailVerified || !activeId) { setMessages([]); return }
    return watchMessages(activeId, setMessages, () => setStatus('This conversation could not load.'))
  }, [user?.uid, user?.emailVerified, activeId])

  useEffect(() => {
    if (!user?.emailVerified) return
    const targetUid = new URLSearchParams(window.location.search).get('with')
    if (!targetUid || targetUid === user.uid) return
    let cancelled = false
    void (async () => {
      try {
        const contact = await getDoc(doc(createDb(), 'users', targetUid))
        if (!contact.exists() || contact.data().isDiscoverable !== true || contact.data().profileVisibility !== 'public' || contact.data().isSuspended === true) throw new Error('This profile is not available for direct messages.')
        const data = contact.data()
        if (!cancelled) {
          const contact = { name: String(data.displayName || 'Arcanix member'), handle: String(data.handle || ''), accountType: data.accountType === 'team' ? 'team' as const : 'player' as const }
          contactsRef.current[targetUid] = contact
          setContacts((current) => ({ ...current, [targetUid]: contact }))
        }
        const id = await openConversation(user.uid, targetUid)
        if (!cancelled) { setActiveId(id); setStatus('') }
      } catch (error) { if (!cancelled) setStatus(error instanceof Error ? error.message : 'Could not open this conversation.') }
    })()
    return () => { cancelled = true }
  }, [user?.uid, user?.emailVerified])

  const activeThread = threads.find((thread) => thread.id === activeId) ?? null
  const activeContact = useMemo(() => activeThread ? contacts[activeThread.otherUid] ?? fallbackContact : null, [activeThread, contacts])

  async function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user?.emailVerified || !activeId || !draft.trim()) return
    setBusy(true); setStatus('')
    try { await sendDirectMessage(activeId, user.uid, draft); setDraft('') }
    catch (error) { setStatus(error instanceof Error ? error.message : 'Message could not send. Try again.') }
    setBusy(false)
  }

  async function refreshVerification() {
    if (!user) return
    setBusy(true)
    try {
      await reload(user)
      if (!user.emailVerified) { setStatus('The confirmation is not active yet. Open the email link, then try again.'); setBusy(false); return }
      await user.getIdToken(true)
      setUser(user)
      setStatus('Email confirmed. Your inbox is ready.')
    } catch { setStatus('Could not refresh your account yet. Please try again.') }
    setBusy(false)
  }

  return <main className="messages-page">
    <header className="messages-topbar"><Link className="brand" href="/"><b>A</b> ARCANIX</Link><span>PRIVATE PLAYER & TEAM COMMS</span><Link className="messages-back" href="/">Back to arena ↗</Link></header>
    {checking ? <p className="messages-gate">Checking your Arcanix session…</p> : !user ? <section className="messages-gate"><p className="eyebrow">ARENA COMMS</p><h1>Connect player to player.</h1><p>Sign in with a verified Arcanix account to message discoverable players and teams.</p><Link className="cta" href="/?auth=login">Sign in to messages ↗</Link></section> : !user.emailVerified ? <section className="messages-gate"><p className="eyebrow">VERIFY YOUR ACCOUNT</p><h1>Messages unlock after email verification.</h1><p>Open the Arcanix verification link. You’ll stay signed in—come back here and refresh your verification status.</p><button className="cta" onClick={() => void refreshVerification()} disabled={busy}>{busy ? 'Checking…' : 'I’ve verified — continue ↗'}</button><Link href="/">Return to Arcanix</Link></section> : <section className="messages-shell">
      <aside className="inbox-panel"><div className="inbox-heading"><p className="eyebrow">PLAYER + TEAM NETWORK</p><h1>Direct messages</h1><span>{threads.length} CONVERSATIONS</span></div>{threads.length ? <div className="thread-list">{threads.map((thread) => { const contact = contacts[thread.otherUid] ?? fallbackContact; return <button type="button" key={thread.id} className={`thread-item ${thread.id === activeId ? 'active' : ''}`} onClick={() => { setActiveId(thread.id); setStatus('') }}><i>{initials(contact.name)}</i><span><strong>{contact.name}</strong><small>@{contact.handle || 'member'} · {contact.accountType === 'team' ? 'TEAM' : 'PLAYER'}</small><em>{thread.lastMessage || 'Start your conversation'}</em></span></button> })}</div> : <div className="inbox-empty"><span>◉</span><h2>No conversations yet.</h2><p>Find a player or team in discovery and send a message to open a private chat.</p><Link href="/#talent">Explore the network ↗</Link></div>}<Link className="inbox-discover" href="/#talent">Discover players and teams ↗</Link></aside>
      <section className="chat-panel">{activeThread && activeContact ? <><header className="chat-heading"><i>{initials(activeContact.name)}</i><div><strong>{activeContact.name}</strong><span>@{activeContact.handle || 'member'} · {activeContact.accountType === 'team' ? 'TEAM' : 'PLAYER'}</span></div></header><div className="chat-messages" aria-live="polite">{messages.length ? messages.map((message) => <article className={`chat-bubble ${message.senderId === user.uid ? 'mine' : ''}`} key={message.id}><p>{message.body}</p><time>{message.createdAt?.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) ?? 'Sending…'}</time></article>) : <div className="chat-empty"><span>✦</span><h2>Make the first connection.</h2><p>Keep it respectful. Share a tryout, roster opening, or a play worth talking about.</p></div>}</div><form className="chat-compose" onSubmit={submitMessage}><label className="sr-only" htmlFor="direct-message">Write a direct message</label><textarea id="direct-message" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={2000} placeholder="Message this player or team…" disabled={busy} /><div><span>{draft.length}/2,000 · Private to this conversation</span><button className="cta" disabled={busy || !draft.trim()}>{busy ? 'Sending…' : 'Send message ↗'}</button></div></form></> : <div className="chat-empty chat-prompt"><span>✦</span><h2>Your next connection could start here.</h2><p>Open a discoverable player or team profile and choose Message to start a private conversation.</p><Link href="/#talent">Find your next teammate ↗</Link></div>}</section>
    </section>}
    {status && <p className="messages-status" role="status">{status}</p>}
  </main>
}
