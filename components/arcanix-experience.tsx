'use client'

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { onAuthStateChanged, reload, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signOut as firebaseSignOut, type User } from 'firebase/auth'
import { doc, getDoc } from 'firebase/firestore'
import { createAuth, createDb, isFirebaseConfigured } from '@/lib/firebase/client'
import { activateVerifiedProfile, addPlayerItem, claimHandle, createPlayerAccount, gameCatalog, loadDirectory as fetchDirectory, loadPlayer, removePlayerItem, saveCompetitive as persistCompetitive, type PlayerData } from '@/lib/firebase/data'
import { PlayerPosts } from '@/components/player-posts'
import { SocialFeed } from '@/components/social-feed'
import { GamingNews } from '@/components/gaming-news'
import { displayNameIssue, passwordChecks, passwordIssue, usernameIssue } from '@/lib/validation'

type Profile = { id: string; account_type: 'player' | 'team'; handle: string; display_name: string; headline: string | null; bio: string | null; city: string | null; country_code: string | null; is_discoverable: boolean; profile_visibility: string; primary_game_id: string; primary_role: string; rank_label: string; availability: string; avatar_path: string; skills: Array<{ id: string; game_id: string; role_name: string; rank_label: string | null; years_experience: number | null }>; achievements: Array<{ id: string; title: string; issuer: string | null; placement: string | null; achieved_on: string | null }>; experience: Array<{ id: string; title: string; team_name: string | null; description: string | null; started_on: string | null; ended_on: string | null; is_current: boolean }> }
type Player = { id: string; account_type: 'player' | 'team'; handle: string; display_name: string; headline: string | null; city: string | null; country_code: string | null; game: string; availability: string; roles: string[] }
type Game = { id: string; name: string }
type Skill = { id: string; game_id: string; role_name: string; rank_label: string | null; years_experience: number | null }
type Achievement = { id: string; title: string; issuer: string | null; placement: string | null; achieved_on: string | null }
type Experience = { id: string; title: string; team_name: string | null; description: string | null; started_on: string | null; ended_on: string | null; is_current: boolean }
type Visibility = 'public' | 'members' | 'private'
type AuthMode = 'login' | 'signup' | 'recovery'
type AccountType = 'player' | 'team'
type LoginRole = AccountType | 'admin'
type Founder = { name: string; role: string; description: string; portrait?: string }
const founders: Founder[] = [
  { name: 'Tanai Sri Raj Adapa', role: 'Research Manager & Team Leader', description: 'Leads research and team coordination as Arcanix builds a more connected path for esports talent.', portrait: '/images/founders/tanai-sri-raj-adapa.webp' },
  { name: 'Bhanupratap Singh Rathore', role: 'Cyber Security Analyst', description: 'Brings a security-first perspective to the platform and the way players connect.', portrait: '/images/founders/bhanupratap-singh-rathore.png' },
  { name: 'Shubham Srivastava', role: 'UI/UX Designer & Graphic Designer', description: 'Shapes the Arcanix interface and visual identity around the needs of players and teams.', portrait: '/images/founders/shubham-srivastava.webp' },
  { name: 'Milind Raaj', role: 'Content Writer', description: 'Turns the team’s ideas into clear stories for the Arcanix community.', portrait: '/images/founders/milind-raaj.png' },
]
function parseVisibility(value: string): Visibility { return value === 'members' || value === 'private' ? value : 'public' }

function explainAuthError(error: unknown, mode: AuthMode) {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : ''
  if (code === 'auth/email-already-in-use') return 'That email already has an Arcanix account. Sign in or reset your password.'
  if (code === 'auth/invalid-email') return 'Enter a valid email address and try again.'
  if (code === 'auth/weak-password') return 'Use 10–72 characters with an uppercase letter, a lowercase letter, a number, and a symbol.'
  if (code === 'auth/operation-not-allowed') return 'Email sign up is not enabled for Arcanix. Contact the site administrator.'
  if (code === 'auth/unauthorized-domain') return 'This website is not enabled for Arcanix sign-in. Contact the site administrator.'
  if (code === 'auth/unauthorized-continue-uri') return 'Arcanix rejected this email link domain. Contact the site administrator, then request a fresh link.'
  if (code === 'auth/invalid-continue-uri') return 'Arcanix rejected the email link address. Contact the site administrator.'
  if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') return 'This email link has expired or was already used. Request a new verification or password reset email.'
  if (code === 'auth/network-request-failed') return 'Arcanix could not connect. Check your internet connection and try again.'
  if (code === 'auth/too-many-requests') return 'Arcanix temporarily paused requests from this device. Wait a few minutes and try again.'
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') return 'Sign-in failed. Check your email and password, or reset your password.'
  if (code === 'permission-denied' || code === 'firestore/permission-denied') return 'Your account is ready, but Arcanix could not finish setting up the profile. Contact the site administrator.'
  if (code === 'handle-taken' || (error instanceof Error && /handle-taken/.test(error.message))) return 'That username is already in use. Choose another one.'
  if (code) return `${mode === 'login' ? 'Sign in' : 'Account setup'} failed (${code.replace(/^auth\//, '')}). Please try again or contact the site administrator.`
  return mode === 'login' ? 'Sign-in failed. Check your details and try again.' : 'Account setup failed. Please try again.'
}

function initials(name: string) { return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'A' }

export function ArcanixExperience() {
  const configured = isFirebaseConfigured()
  const [user, setUser] = useState<User | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState<AuthMode>('signup')
  const [signupType, setSignupType] = useState<AccountType>('player')
  const [loginRole, setLoginRole] = useState<LoginRole>('player')
  const [authMessage, setAuthMessage] = useState('')
  const [authMessageSuccess, setAuthMessageSuccess] = useState(false)
  const [authBusy, setAuthBusy] = useState(false)
  const [confirmationEmail, setConfirmationEmail] = useState('')
  const [dashboard, setDashboard] = useState(false)
  const [mobileMenu, setMobileMenu] = useState(false)
  const [filter, setFilter] = useState('')
  const [profile, setProfile] = useState<Profile | null>(null)
  const [visibility, setVisibility] = useState<Visibility>('public')
  const [games, setGames] = useState<Game[]>([])
  const [primaryGame, setPrimaryGame] = useState('')
  const [primaryRole, setPrimaryRole] = useState('')
  const [rankLabel, setRankLabel] = useState('')
  const [availability, setAvailability] = useState('open')
  const [skills, setSkills] = useState<Skill[]>([])
  const [achievements, setAchievements] = useState<Achievement[]>([])
  const [experience, setExperience] = useState<Experience[]>([])
  const [directory, setDirectory] = useState<Player[]>([])
  const [directoryLoading, setDirectoryLoading] = useState(false)
  const [directoryError, setDirectoryError] = useState('')
  const [profileMessage, setProfileMessage] = useState('')
  const [profileBusy, setProfileBusy] = useState(false)

  const loadProfile = useCallback(async (userId: string) => {
    const source = await loadPlayer(userId)
    const row: Profile | null = source ? { id: source.id, account_type: source.accountType, handle: source.handle, display_name: source.displayName, headline: source.headline, bio: source.bio, city: source.city, country_code: source.countryCode, is_discoverable: source.isDiscoverable, profile_visibility: source.profileVisibility, primary_game_id: source.primaryGameId, primary_role: source.primaryRole, rank_label: source.rankLabel, availability: source.availability, avatar_path: source.avatarPath, skills: source.skills.map((item) => ({ id: item.id, game_id: item.gameId, role_name: item.roleName, rank_label: item.rankLabel, years_experience: item.yearsExperience })), achievements: source.achievements.map((item) => ({ id: item.id, title: item.title, issuer: item.issuer, placement: item.placement, achieved_on: item.achievedOn })), experience: source.experience.map((item) => ({ id: item.id, title: item.title, team_name: item.teamName, description: item.description, started_on: item.startedOn, ended_on: item.endedOn, is_current: item.isCurrent })) } : null
    setProfile(row)
    if (!row) return
    setVisibility(parseVisibility(row.profile_visibility)); setPrimaryGame(row.primary_game_id); setPrimaryRole(row.primary_role)
    setRankLabel(row.rank_label); setAvailability(row.availability)
    setGames(gameCatalog.map((name) => ({ id: name, name })))
    setSkills(row.skills); setAchievements(row.achievements); setExperience(row.experience)
  }, [])

  const loadDirectory = useCallback(async () => {
    if (!configured || !user) return
    setDirectoryLoading(true); setDirectoryError('')
    try { setDirectory((await fetchDirectory(user.uid)).map((player) => ({ id: player.id, account_type: player.accountType, handle: player.handle, display_name: player.displayName, headline: player.headline, city: player.city, country_code: player.countryCode, game: player.game, availability: player.availability, roles: player.roles }))) }
    catch { setDirectory([]); setDirectoryError('Network discovery is temporarily unavailable. Please try again.') }
    setDirectoryLoading(false)
  }, [configured, user?.uid])

  useEffect(() => {
    if (!configured) { setAuthLoading(false); return }
    const auth = createAuth(); let active = true
    const sync = async () => {
      await auth.authStateReady()
      const signedInUser = auth.currentUser
      if (!active) return
      if (!signedInUser) { setUser(null); setAuthLoading(false); return }
      setUser(signedInUser)
      try { await loadProfile(signedInUser.uid) } catch { if (active) setProfileMessage('Some profile information could not be loaded. Refresh or try again.') }
      if (active) setAuthLoading(false)
    }
    void sync().catch(() => {
      if (active) { setUser(null); setAuthLoading(false); setProfileMessage('Arcanix is unavailable right now. Try again when the connection is restored.') }
    })
    const unsubscribe = onAuthStateChanged(auth, (signedInUser) => {
      setUser(signedInUser)
      if (signedInUser) {
        setProfile((current) => current?.id === signedInUser.uid ? current : null)
        queueMicrotask(() => { void loadProfile(signedInUser.uid).catch(() => setProfileMessage('Unable to load your saved profile.')) })
      }
      else { setProfile(null) }
      setAuthLoading(false)
    })
    return () => { active = false; unsubscribe() }
  }, [configured, loadProfile])
  useEffect(() => { if (user) void loadDirectory() }, [user, loadDirectory])

  const filteredDirectory = useMemo(() => {
    const query = filter.trim().toLocaleLowerCase()
    return query ? directory.filter((player) => [player.display_name, player.handle, player.headline, player.city, player.country_code, player.game, ...player.roles].some((value) => value?.toLocaleLowerCase().includes(query))) : directory
  }, [directory, filter])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const authResult = params.get('auth')
    if (authResult === 'callback-error') {
      setAuthMode('login'); setAuthMessage('This confirmation or password-reset link is invalid, expired, or already used. Request a fresh email and try again.'); setAuthMessageSuccess(false); setAuthOpen(true)
      window.history.replaceState(null, '', window.location.pathname + window.location.hash)
    } else if (authResult === 'confirmed') {
      const currentUser = createAuth().currentUser
      if (currentUser) {
        void reload(currentUser).then(() => currentUser.getIdToken(true)).then(async () => {
          setUser(currentUser)
          if (currentUser.emailVerified) {
            await activateVerifiedProfile(currentUser.uid)
            await loadProfile(currentUser.uid)
            setDashboard(true)
            setProfileMessage('Email verified. You are signed in and ready to play.')
          }
        }).catch(() => setProfileMessage('Your email is confirmed. Return to the open Arcanix tab and choose “I’ve verified — continue”.'))
      } else setProfileMessage('Your email is confirmed. Sign in to open your Arcanix account.')
      window.history.replaceState(null, '', window.location.pathname + window.location.hash)
    } else if (authResult === 'login' || authResult === 'recovery') {
      if (params.get('role') === 'admin') setLoginRole('admin')
      openAuth(authResult)
      window.history.replaceState(null, '', window.location.pathname + window.location.hash)
    }
  }, [loadProfile])

  async function shareListing() {
    if (!profile) return
    const url = window.location.origin + '/players/' + encodeURIComponent(profile.handle)
    try {
      if (navigator.share) await navigator.share({ title: profile.display_name + ' · Arcanix', text: 'Player listing on Arcanix', url })
      else { await navigator.clipboard.writeText(url); setProfileMessage('Player listing link copied. Share it with teams.') }
    } catch {
      try { await navigator.clipboard.writeText(url); setProfileMessage('Player listing link copied. Share it with teams.') }
      catch { setProfileMessage('Could not copy the listing link in this browser.') }
    }
  }
  function openAuth(mode: AuthMode) { setAuthMode(mode); setAuthMessage(''); setAuthMessageSuccess(false); setConfirmationEmail(''); setAuthOpen(true); setMobileMenu(false) }

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setAuthMessage(''); setAuthMessageSuccess(false)
    if (!configured) { setAuthMessage('Arcanix accounts are temporarily unavailable. Please try again later.'); return }
    const values = new FormData(event.currentTarget); const email = String(values.get('email') ?? '').trim(); const password = String(values.get('password') ?? '')
    const name = String(values.get('name') ?? '').trim(); const handle = String(values.get('handle') ?? '').trim().toLowerCase(); const accountType: AccountType = values.get('account_type') === 'team' ? 'team' : 'player'; const selectedLoginRole: LoginRole = values.get('login_role') === 'admin' ? 'admin' : values.get('login_role') === 'team' ? 'team' : 'player'; const discoverable = values.get('discoverable') === 'on'
    if (authMode === 'signup') {
      const confirmation = String(values.get('password_confirmation') ?? '')
      const nameProblem = displayNameIssue(name)
      if (nameProblem) { setAuthMessage(nameProblem); return }
      const handleProblem = usernameIssue(handle)
      if (handleProblem) { setAuthMessage(handleProblem); return }
      const passwordProblem = passwordIssue(password)
      if (passwordProblem) { setAuthMessage(passwordProblem); return }
      if (password !== confirmation) { setAuthMessage('The passwords do not match.'); return }
    }
    setAuthBusy(true); const auth = createAuth()
    if (authMode === 'recovery') {
      try {
        // Let Firebase's hosted action handler process reset links. This avoids a
        // fragile continue URL that fails on Vercel preview domains.
        await sendPasswordResetEmail(auth, email)
        setAuthMessage('If an account exists for that email, Arcanix will send a secure password reset link. Follow its instructions, then sign in here.'); setAuthMessageSuccess(true)
      } catch (error) { setAuthMessage(explainAuthError(error, authMode)) }
      setAuthBusy(false); return
    }
    try {
      const signedInUser = authMode === 'signup' ? await createPlayerAccount(email, password, name, handle, accountType, discoverable) : (await signInWithEmailAndPassword(auth, email, password)).user
      if (!signedInUser.emailVerified) { setUser(signedInUser); setConfirmationEmail(email); if (authMode === 'login') await sendEmailVerification(signedInUser); setAuthMessage(`Your account is pending email verification. We sent a link to ${email}. Until you verify, your listing stays hidden from other players and you cannot browse, post, message, or send recruitment requests. Check Inbox and Spam. If you cannot open this inbox, sign out and register with an email you can access.`); setAuthMessageSuccess(true); setAuthBusy(false); return }
      if (authMode === 'login' && selectedLoginRole === 'admin') {
        const adminGrant = await getDoc(doc(createDb(), 'admins', signedInUser.uid))
        if (signedInUser.email?.toLowerCase() !== 'acadmiasri@gmail.com' && !adminGrant.exists()) {
          await firebaseSignOut(auth)
          setAuthMessage('This account does not have administrator access. Admin access is granted by the Arcanix owner; choose Player or Team to sign in normally.')
          setAuthBusy(false)
          return
        }
        window.location.assign('/admin')
        return
      }
      if (authMode === 'login') {
        const signedInProfile = await loadPlayer(signedInUser.uid)
        if (!signedInProfile) {
          await firebaseSignOut(auth)
          setAuthMessage('This account has no Arcanix player or team profile yet. Create a player or team account, or use Admin sign-in if this is an administrator account.')
          setAuthBusy(false)
          return
        }
        if (signedInProfile.accountType !== selectedLoginRole) {
          await firebaseSignOut(auth)
          setAuthMessage(`This email belongs to a ${signedInProfile.accountType} account. Choose ${signedInProfile.accountType === 'team' ? 'Team' : 'Player'} sign-in and try again.`)
          setAuthBusy(false)
          return
        }
      }
      await activateVerifiedProfile(signedInUser.uid)
      setUser(signedInUser)
      try { await loadProfile(signedInUser.uid) } catch { setProfileMessage('Account created, but its profile could not be loaded.') }
      setAuthBusy(false)
      setAuthOpen(false); setDashboard(true)
    } catch (error) { await firebaseSignOut(auth).catch(() => undefined); setAuthBusy(false); setAuthMessage(explainAuthError(error, authMode)); return }
  }

  async function resendConfirmation() {
    const currentUser = createAuth().currentUser
    if (!configured || !confirmationEmail || !currentUser || currentUser.email !== confirmationEmail) return
    setAuthBusy(true)
    try { await sendEmailVerification(currentUser); setAuthMessage(`A fresh verification link was sent to ${confirmationEmail}. You remain signed in here.`); setAuthMessageSuccess(true) }
    catch (error) { setAuthMessage(explainAuthError(error, 'login')); setAuthMessageSuccess(false) }
    setAuthBusy(false)
  }

  async function continueAfterVerification() {
    const auth = createAuth()
    const currentUser = auth.currentUser
    if (!currentUser) { setAuthMessage('Your sign-in expired. Sign in again after verifying your email.'); setAuthMessageSuccess(false); return }
    setAuthBusy(true)
    try {
      await reload(currentUser)
      if (!currentUser.emailVerified) { setAuthMessage('We haven’t received the confirmation yet. Open the email link, then try this button again.'); setAuthMessageSuccess(false); setAuthBusy(false); return }
      await currentUser.getIdToken(true)
      setUser(currentUser)
      setConfirmationEmail('')
      if (authMode === 'login' && loginRole === 'admin') {
        const grant = await getDoc(doc(createDb(), 'admins', currentUser.uid))
        if (currentUser.email?.toLowerCase() !== 'acadmiasri@gmail.com' && !grant.exists()) { await firebaseSignOut(auth); setAuthMessage('This account does not have administrator access. Admin access is granted by the Arcanix owner.'); setAuthMessageSuccess(false); setAuthBusy(false); return }
        window.location.assign('/admin')
        return
      }
      await activateVerifiedProfile(currentUser.uid)
      await loadProfile(currentUser.uid)
      setAuthBusy(false)
      setAuthOpen(false)
      setDashboard(true)
    } catch (error) { setAuthMessage(explainAuthError(error, 'login')); setAuthMessageSuccess(false); setAuthBusy(false) }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setProfileMessage('')
    if (!configured || !user || !profile || profile.id !== user.uid) { setProfileMessage('Your profile is still loading, or your session has expired. Please try again.'); return }
    const values = new FormData(event.currentTarget)
    const displayName = String(values.get('display_name') ?? '').trim(), handle = String(values.get('handle') ?? '').trim().toLowerCase()
    const headline = String(values.get('headline') ?? '').trim(), city = String(values.get('city') ?? '').trim(), countryCode = String(values.get('country_code') ?? '').trim().toUpperCase(), bio = String(values.get('bio') ?? '').trim()
    const displayNameProblem = displayNameIssue(displayName)
    if (displayNameProblem) { setProfileMessage(displayNameProblem); return }
    const handleProblem = usernameIssue(handle)
    if (handleProblem) { setProfileMessage(handleProblem); return }
    if (headline.length > 160 || city.length > 100 || bio.length > 500 || (countryCode && !/^[A-Z]{2}$/.test(countryCode))) { setProfileMessage('Check the field limits. Country code must be two letters.'); return }
    setProfileBusy(true)
    try {
      await claimHandle(user.uid, profile.handle, handle, { displayName, headline: headline || null, city: city || null, countryCode: countryCode || null, bio: bio || null, isDiscoverable: values.get('is_discoverable') === 'on', profileVisibility: visibility })
      await loadProfile(user.uid); await loadDirectory(); setProfileMessage('Profile saved successfully.')
    }
    catch (error) { setProfileMessage(error instanceof Error && /handle-taken/.test(error.message) ? 'That username is already in use.' : 'Could not save your profile. Please try again.') }
    setProfileBusy(false)
  }

  async function saveCompetitive(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user) { setProfileMessage('Sign in to edit competitive details.'); return }
    setProfileBusy(true)
    try { await persistCompetitive(user.uid, { primaryGameId: primaryGame || null, primaryRole: primaryRole.trim() || null, rankLabel: rankLabel.trim() || null, availability }); await loadProfile(user.uid); setProfileMessage('Competitive details saved.') }
    catch { setProfileMessage('Could not save competitive details. Please try again.') }
    setProfileBusy(false)
  }

  async function addSkill(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!user) return
    const values = new FormData(event.currentTarget); const gameId = String(values.get('game_id') ?? ''), role = String(values.get('role_name') ?? '').trim(), rank = String(values.get('rank_label') ?? '').trim()
    if (!gameId || !role) { setProfileMessage('Choose a game and enter a role before adding a skill.'); return }
    setProfileBusy(true)
    try { await addPlayerItem(user.uid, 'skills', { gameId, roleName: role, rankLabel: rank || null, yearsExperience: null, isPrimary: skills.length === 0 }); await loadProfile(user.uid); setProfileMessage('Game and role added.') }
    catch { setProfileMessage('Could not add the skill. Please check the game and retry.') }
    setProfileBusy(false)
  }

  async function removeSkill(id: string) {
    if (!user) return
    try { await removePlayerItem(user.uid, 'skills', id); await loadProfile(user.uid) } catch { setProfileMessage('Could not remove this skill.') }
  }

  async function addAchievement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!user) return
    const form = event.currentTarget
    const values = new FormData(form); const title = String(values.get('title') ?? '').trim()
    if (!title) return
    setProfileBusy(true)
    try { await addPlayerItem(user.uid, 'achievements', { title, issuer: String(values.get('issuer') ?? '').trim() || null, placement: String(values.get('placement') ?? '').trim() || null, achievedOn: String(values.get('achieved_on') ?? '') || null }); form.reset(); await loadProfile(user.uid); setProfileMessage('Achievement added.') }
    catch { setProfileMessage('Could not add achievement. Please try again.') }
    setProfileBusy(false)
  }

  async function addExperience(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!user) return
    const form = event.currentTarget
    const values = new FormData(form); const title = String(values.get('title') ?? '').trim()
    if (!title) return
    setProfileBusy(true)
    try { await addPlayerItem(user.uid, 'experience', { title, teamName: String(values.get('team_name') ?? '').trim() || null, description: String(values.get('description') ?? '').trim() || null, startedOn: String(values.get('started_on') ?? '') || null, endedOn: null, isCurrent: values.get('is_current') === 'on' }); form.reset(); await loadProfile(user.uid); setProfileMessage('Experience added.') }
    catch { setProfileMessage('Could not add experience. Please try again.') }
    setProfileBusy(false)
  }

  async function signOut() {
    try { await firebaseSignOut(createAuth()) } catch { setProfileMessage('Sign out failed. Please try again.'); return }
    setUser(null); setProfile(null); setDashboard(false); setProfileMessage('')
  }

  const gameName = (gameId: string) => games.find((game) => game.id === gameId)?.name ?? 'Game'
  if (dashboard) return <section className="dashboard-screen"><header><button className="brand" onClick={() => setDashboard(false)}><b>A</b> ARCANIX</button><span>{profile?.display_name ?? 'My esports profile'}</span><a className="dashboard-recruit-link" href="/recruitment">Recruitment ↗</a>{user && <><span className="header-avatar">{initials(profile?.display_name ?? user.email ?? 'A')}</span><button className="plain" onClick={() => void signOut()}>Sign out</button></>}</header>{authLoading ? <p className="dashboard-state status-block">Checking your session…</p> : !user ? <main className="dashboard-state"><h1>Sign in to access your Arcanix account.</h1><button className="cta" onClick={() => openAuth('login')}>Log in</button><button className="link" onClick={() => setDashboard(false)}>Back to Arcanix</button></main> : !profile ? <main className="dashboard-state"><p className="status-block">{profileMessage || 'Loading your saved profile…'}</p><button className="plain" onClick={() => void loadProfile(user.uid)}>Retry profile load</button></main> : <main className="dashboard-grid"><aside><div className="profile-panel"><div className="cover" /><div className="profile-photo-row"><div className="avatar-placeholder">{initials(profile.display_name)}</div><strong>{profile.display_name}</strong></div><p>@{profile.handle} · {profile.city || 'Add your location'}</p><form onSubmit={saveProfile} className="profile-edit"><label>{profile.account_type === 'team' ? 'TEAM NAME' : 'PLAYER NAME'}<input name="display_name" defaultValue={profile.display_name} maxLength={100} required /></label><label>USERNAME<input name="handle" defaultValue={profile.handle} pattern="[a-zA-Z0-9_]{3,30}" required /></label><label>HEADLINE<input name="headline" defaultValue={profile.headline ?? ''} maxLength={160} placeholder={profile.account_type === 'team' ? 'Valorant team · recruiting duelist' : 'Player · IGL · Content creator'} /></label><label>LOCATION<input name="city" defaultValue={profile.city ?? ''} maxLength={100} /></label><label>COUNTRY CODE<input name="country_code" defaultValue={profile.country_code ?? ''} maxLength={2} placeholder="IN" /></label><label>BIO<textarea name="bio" defaultValue={profile.bio ?? ''} maxLength={500} /></label><label>PROFILE VISIBILITY<select value={visibility} onChange={(event) => setVisibility(parseVisibility(event.target.value))}><option value="public">Public</option><option value="members">Connections and team members</option><option value="private">Only me</option></select></label><label className="check-label"><input type="checkbox" name="is_discoverable" defaultChecked={profile.is_discoverable} /> Show in network discovery</label><button className="cta" disabled={profileBusy}>{profileBusy ? 'Saving…' : 'Save profile'}</button></form></div><p className="sdg">17<br /><small>PARTNERSHIPS FOR THE GOALS</small></p></aside><section><p className="eyebrow">YOUR ESPORTS PROFILE</p><h1>Welcome, {profile.display_name}.</h1><div className="share">Your player card can be shared straight with teams. Set availability to Open to opportunities and make your listing public.</div><div className="listing-actions">{profile.account_type === 'player' && <button type="button" className="link" onClick={() => void shareListing()}>Share player listing ↗</button>}<a className="link" href="/recruitment">Open recruitment inbox ↗</a></div><form className="profile-edit profile-section" onSubmit={saveCompetitive}><h3>{profile.account_type === 'team' ? 'Team recruitment profile' : 'Competitive details'}</h3><label>{profile.account_type === 'team' ? 'RECRUITING GAME' : 'PREFERRED GAME'}<select value={primaryGame} onChange={(event) => setPrimaryGame(event.target.value)}><option value="">Choose a game</option>{games.map((game) => <option key={game.id} value={game.id}>{game.name}</option>)}</select></label><label>{profile.account_type === 'team' ? 'ROSTER ROLES' : 'PRIMARY ROLE'}<input value={primaryRole} onChange={(event) => setPrimaryRole(event.target.value)} maxLength={100} placeholder={profile.account_type === 'team' ? 'IGL, entry, support…' : 'Entry fragger, IGL, support…'} /></label><label>{profile.account_type === 'team' ? 'TEAM LEVEL' : 'RANK'}<input value={rankLabel} onChange={(event) => setRankLabel(event.target.value)} maxLength={100} placeholder={profile.account_type === 'team' ? 'Academy · semi-pro · pro' : 'Your current rank'} /></label><label>AVAILABILITY<select value={availability} onChange={(event) => setAvailability(event.target.value)}><option value="open">{profile.account_type === 'team' ? 'Actively recruiting' : 'Open to opportunities'}</option><option value="limited">{profile.account_type === 'team' ? 'Limited roster spots' : 'Limited availability'}</option><option value="not_looking">{profile.account_type === 'team' ? 'Roster complete' : 'Not looking'}</option></select></label><button className="cta" disabled={profileBusy}>Save game profile</button></form><section className="profile-section"><h3>{profile.account_type === 'team' ? 'Roster games and roles' : 'Games and skills'}</h3><form className="profile-edit" onSubmit={addSkill}><label>GAME<select name="game_id" defaultValue=""><option value="">Choose game</option>{games.map((game) => <option key={game.id} value={game.id}>{game.name}</option>)}</select></label><label>ROLE<input name="role_name" maxLength={100} required /></label><label>{profile.account_type === 'team' ? 'TEAM LEVEL' : 'RANK'}<input name="rank_label" maxLength={100} /></label><button className="plain" disabled={profileBusy}>Add game and role</button></form><div className="profile-list">{skills.map((skill) => <article key={skill.id}><strong>{gameName(skill.game_id)} · {skill.role_name}</strong><p>{skill.rank_label || 'Rank not listed'}{skill.years_experience ? ` · ${skill.years_experience} years` : ''}</p><button onClick={() => void removeSkill(skill.id)}>Remove</button></article>)}</div></section><section className="profile-section"><h3>Achievements</h3><form className="profile-edit" onSubmit={addAchievement}><label>TITLE<input name="title" maxLength={200} required /></label><label>ISSUER<input name="issuer" maxLength={150} /></label><label>PLACEMENT<input name="placement" maxLength={100} placeholder="1st place, finalist…" /></label><label>DATE<input name="achieved_on" type="date" /></label><button className="plain" disabled={profileBusy}>Add achievement</button></form><div className="profile-list">{achievements.map((item) => <article key={item.id}><strong>{item.title}</strong><p>{[item.issuer, item.placement, item.achieved_on].filter(Boolean).join(' · ')}</p></article>)}</div></section><section className="profile-section"><h3>{profile.account_type === 'team' ? 'Roster history' : 'Team experience'}</h3><form className="profile-edit" onSubmit={addExperience}><label>ROLE OR TITLE<input name="title" maxLength={150} required /></label><label>TEAM<input name="team_name" maxLength={150} /></label><label>STARTED<input name="started_on" type="date" /></label><label>DESCRIPTION<textarea name="description" maxLength={2000} /></label><label className="check-label"><input name="is_current" type="checkbox" /> Current team</label><button className="plain" disabled={profileBusy}>Add experience</button></form><div className="profile-list">{experience.map((item) => <article key={item.id}><strong>{item.title}{item.team_name ? ` · ${item.team_name}` : ''}</strong><p>{item.description}{item.is_current ? ' · Current' : ''}</p></article>)}</div></section><h2>Player and team directory</h2><DirectoryList rows={filteredDirectory} loading={directoryLoading} error={directoryError} signedIn onRetry={() => void loadDirectory()} /></section><PlayerPosts userId={user.uid} /><aside><h3>{profile.account_type === 'team' ? 'Recruiting' : 'Find your next team'}</h3><p>{profile.account_type === 'team' ? 'Publish team updates and make your roster profile discoverable so players can find you.' : 'Use the team directory and live arena feed to find teams and open roster calls.'}</p><div className="status-block">Your directory listing is governed by discoverability, profile visibility, and database RLS.</div></aside></main>}{profileMessage && <p className="dashboard-toast" role="status">{profileMessage}</p>}{authOpen && <AuthModal mode={authMode} message={authMessage} messageSuccess={authMessageSuccess} busy={authBusy} signupType={signupType} loginRole={loginRole} onLoginRoleChange={setLoginRole} onSignupTypeChange={setSignupType} onSubmit={submitAuth} onClose={() => setAuthOpen(false)} onSwitch={() => openAuth(authMode === 'login' ? 'recovery' : 'login')} confirmationEmail={confirmationEmail} onResend={resendConfirmation} onContinueAfterVerification={continueAfterVerification} onSignup={() => openAuth('signup')} />}</section>

  const tickerItems = [...gameCatalog.map((name) => ({ label: name, kind: 'game' as const })), ...directory.slice(0, 12).map((account) => ({ label: `${account.display_name} · @${account.handle}`, kind: account.account_type }))]
  const renderTickerGroup = (suffix: string, hidden = false) => <span className="ticker-group" aria-hidden={hidden || undefined}>{tickerItems.map((item, index) => <span className={`ticker-item ${item.kind}`} key={`${suffix}-${item.kind}-${index}`}>{item.label}</span>)}{directory.length === 0 && <span className="ticker-item ticker-label">YOUR NEXT SQUAD STARTS HERE</span>}</span>

  return <><main><header className="topbar"><a className="brand" href="#home" aria-label="Arcanix home"><b>A</b> ARCANIX</a><form className="topbar-search" role="search" onSubmit={(event) => { event.preventDefault(); document.getElementById('talent')?.scrollIntoView({ behavior: 'smooth' }) }}><span aria-hidden="true">⌕</span><label className="sr-only" htmlFor="network-search">Search esports accounts</label><input id="network-search" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Search players, teams, games, roles" /><button type="submit" aria-label="Search players">↵</button></form><nav aria-label="Main navigation"><a href="#home">Home</a><a href="#feed">Feed</a><a href="#discover">Discover</a><a href="/players">Players</a><a href="#teams">Teams</a><a href="#opportunities">Opportunities</a><a href="/messages">Messages</a><a href="/recruitment">Recruitment</a></nav><a className="admin-passwordless-link" href="/admin/login">Admin sign-in ↗</a><div className="top-actions"><span className="live-dot">PLAYER NETWORK</span>{user ? <><button className="header-avatar" aria-label="Open profile" onClick={() => setDashboard(true)}>{initials(profile?.display_name ?? user.email ?? 'A')}</button><button className="plain" onClick={() => setDashboard(true)}>My profile</button></> : <><button className="plain" onClick={() => openAuth('login')}>Sign in</button><button className="cta" onClick={() => openAuth('signup')}>Create account ↗</button></>}<button className="mobile-menu-toggle plain" aria-expanded={mobileMenu} onClick={() => setMobileMenu((open) => !open)}>{mobileMenu ? 'Close' : 'Menu'}</button></div>{mobileMenu && <nav className="mobile-nav" aria-label="Mobile navigation"><a href="#home" onClick={() => setMobileMenu(false)}>Home</a><a href="#feed" onClick={() => setMobileMenu(false)}>Feed</a><a href="#discover" onClick={() => setMobileMenu(false)}>Discover</a><a href="/players" onClick={() => setMobileMenu(false)}>Players</a><a href="#teams" onClick={() => setMobileMenu(false)}>Teams</a><a href="#opportunities" onClick={() => setMobileMenu(false)}>Opportunities</a><a href="/recruitment" onClick={() => setMobileMenu(false)}>Recruitment</a></nav>}</header><section id="home" className="hero"><div><p className="eyebrow">● THE PROFESSIONAL NETWORK FOR ESPORTS</p><h1>Your game.<br /><em>Your people.</em><br />Your next move.</h1><p>Build a trusted esports identity, meet compatible teammates, and turn your skill into a real opportunity.</p><div className="hero-actions"><button className="cta" onClick={() => user ? setDashboard(true) : openAuth('signup')}>{user ? 'Open your player card ↗' : 'Create your player card ↗'}</button><button className="link" onClick={() => document.getElementById('feed')?.scrollIntoView({ behavior: 'smooth' })}>Enter the arena <span>→</span></button><a className="link" href="/players">Browse player profiles ↗</a></div><div className="trust-row"><span>GAMER IDENTITY</span><span>TEAM & PLAYER DISCOVERY</span><span>OPEN OPPORTUNITIES</span></div></div><div className="hero-card"><div className="hero-card-top"><span>PROFILE PREVIEW · SAMPLE</span><i>ARCANIX</i></div><div className="player-orbit"><div className="orbit-avatar">A</div><span className="orbit-dot dot-one" /><span className="orbit-dot dot-two" /></div><h2>Your player card</h2><p>Game · role · region</p><b>YOUR SKILLS, YOUR STORY</b><div className="hero-stats"><strong>01<small>IDENTITY</small></strong><strong>02<small>DISCOVERY</small></strong><strong>03<small>OPPORTUNITY</small></strong></div></div></section><section className="ticker" aria-label="Esports games and Arcanix players"><div className="ticker-track">{renderTickerGroup("main")}{renderTickerGroup("copy", true)}</div></section><SocialFeed user={user} profile={profile ? { id: profile.id, accountType: profile.account_type, displayName: profile.display_name, headline: profile.headline, primaryGameId: profile.primary_game_id, rankLabel: profile.rank_label } : null} onSignIn={() => openAuth(user ? 'login' : 'signup')} /><GamingNews/><section id="discover" className="section"><p className="eyebrow">ONE CONNECTED ARENA</p><h2>Skill deserves a <em>clearer path.</em></h2><div className="features"><article><b>01 / GAMER IDENTITY</b><h3>Your profile carries your game.</h3><p>Bring ranks, roles, achievements and highlights into one profile teams can trust.</p></article><article><b>02 / SCOUTING</b><h3>Search with intent.</h3><p>Find real player profiles through visibility-aware discovery.</p></article><article><b>03 / OPPORTUNITIES</b><h3>Take your shot.</h3><p>Meet teams and pursue roster opportunities as the network grows.</p></article></div></section><section id="teams" className="dark section"><p className="eyebrow">BUILT FOR TEAMS</p><h2>Find a squad that plays <em>your game.</em></h2><div className="tryouts"><article><span>TEAM & PLAYER DISCOVERY</span><h3>Meet your next teammates.</h3><button onClick={() => user ? setDashboard(true) : openAuth('signup')}>Explore player profiles <i>→</i></button></article><article id="opportunities"><span>ROSTER BUILDING</span><h3>Make your next move.</h3><button onClick={() => user ? setDashboard(true) : openAuth('signup')}>Create a team or player profile <i>→</i></button></article><article><span>PLAYER NETWORK</span><h3>Build a stronger roster.</h3><button onClick={() => document.getElementById('talent')?.scrollIntoView({ behavior: 'smooth' })}>Discover players <i>→</i></button></article></div></section><section id="talent" className="section talent-section"><p className="eyebrow">BUILT FOR TEAMS</p><h2>Browse players by <em>game and role.</em></h2><a className="cta directory-cta" href="/players">Browse player profiles ↗</a><div className="talent-toolbar"><input aria-label="Search players" placeholder="Search name, username, role, or city" value={filter} onChange={(event) => setFilter(event.target.value)} /><span>ESPORTS NETWORK <b>{user ? directory.length : '—'}</b></span></div><DirectoryList rows={filteredDirectory} loading={user ? directoryLoading : authLoading} error={directoryError} signedIn={Boolean(user)} onRetry={() => user ? void loadDirectory() : openAuth('login')} /></section><section id="founders" className="founders"><div className="founders-intro"><p className="eyebrow">THE PEOPLE BEHIND THE ARENA</p><h2>Built by gamers.<br /><em>Backed by purpose.</em></h2><p>We are working toward a more visible, more connected path for the next generation of esports talent.</p><div className="founder-stats"><span><b>04</b> FOUNDERS</span><span><b>01</b> SHARED MISSION</span></div></div><div className="founder-grid">{founders.map((founder, index) => <article className={`founder founder-${index + 1}`} key={founder.name}><div className="founder-photo">{founder.portrait ? <img src={founder.portrait} alt={`${founder.name} portrait`} /> : <span>0{index + 1}</span>}</div><div className="founder-copy"><span>0{index + 1}</span><h3>{founder.name}</h3><p className="founder-role">{founder.role}</p><p className="founder-note">{founder.description}</p></div></article>)}</div></section><section id="impact" className="impact"><b>17</b><div><p className="eyebrow">A SHARED GOAL</p><h2>More access. <em>More possibility.</em></h2><p>Arcanix helps players, teams and communities find one another and collaborate across regions.</p></div><span className="impact-mark">PARTNER<br />TO PLAY</span></section></main><footer><div className="footer-brand"><a className="brand" href="#home"><b>A</b> ARCANIX</a><p>The professional network for esports players, teams, and opportunity.</p></div><div className="footer-links"><div><span>EXPLORE</span><a href="/players">Browse player profiles</a><a href="#teams">Teams</a><a href="#opportunities">Opportunities</a><a href="#founders">Founders</a></div><div><span>MISSION</span><a href="/mission">Our mission</a><a href="https://sdgs.un.org/goals/goal17" target="_blank" rel="noopener noreferrer">SDG 17 impact ↗</a><a href="/impact">Our SDG 17 alignment</a></div></div><div className="footer-cta"><p>READY TO<br /><em>QUEUE UP?</em></p><button className="cta" onClick={() => user ? setDashboard(true) : openAuth('signup')}>Join the network ↗</button></div><div className="footer-bottom"><span>© {new Date().getFullYear()} ARCANIX / INDIA</span><span>DESIGNED FOR THE NEXT PLAY</span><span>PLAY FAIR. BUILD TOGETHER.</span></div></footer>{profileMessage && <p className="dashboard-toast" role="status">{profileMessage}</p>}{authOpen && <AuthModal mode={authMode} message={authMessage} messageSuccess={authMessageSuccess} busy={authBusy} signupType={signupType} loginRole={loginRole} onLoginRoleChange={setLoginRole} onSignupTypeChange={setSignupType} onSubmit={submitAuth} onClose={() => setAuthOpen(false)} onSwitch={() => openAuth(authMode === 'login' ? 'recovery' : 'login')} confirmationEmail={confirmationEmail} onResend={resendConfirmation} onContinueAfterVerification={continueAfterVerification} onSignup={() => openAuth('signup')} />}</>
}

function DirectoryList({ rows, loading, error, signedIn, onRetry }: { rows: Player[]; loading: boolean; error: string; signedIn: boolean; onRetry: () => void }) {
  const [typeFilter, setTypeFilter] = useState<'all' | AccountType>('all')
  const visibleRows = rows.filter((account) => typeFilter === 'all' || account.account_type === typeFilter)
  return <div className="network-directory"><div className="directory-filter" role="tablist" aria-label="Filter esports accounts">{(['all', 'player', 'team'] as const).map((type) => <button type="button" role="tab" aria-selected={typeFilter === type} className={typeFilter === type ? 'selected' : ''} onClick={() => setTypeFilter(type)} key={type}>{type === 'all' ? 'Everyone' : type === 'player' ? 'Players' : 'Teams'}</button>)}</div>
    {loading ? <div className="directory-state" role="status">Loading esports profiles…</div> : error ? <div className="directory-state" role="alert"><p>{error}</p><button className="plain" onClick={onRetry}>Try again</button></div> : !signedIn ? <div className="directory-state"><p>Sign in to discover player and team profiles that are visible to you.</p><button className="cta" onClick={onRetry}>Log in to discover ↗</button></div> : !visibleRows.length ? <div className="directory-state"><p>No visible {typeFilter === 'all' ? 'esports profiles' : typeFilter === 'team' ? 'teams' : 'players'} match this view.</p><p>Finish your profile and enable network discovery to appear here.</p></div> : <div className="results">{visibleRows.map((account) => <article key={account.id}><i aria-hidden="true">{initials(account.display_name)}</i><div><a href={`/players/${encodeURIComponent(account.handle)}`}><b>{account.display_name}</b></a><span className={`account-badge ${account.account_type}`}>{account.account_type === 'team' ? 'TEAM' : 'PLAYER'}</span>{account.account_type === 'team' && <span className={`availability-badge ${account.availability}`}>{account.availability === 'open' ? 'RECRUITING' : account.availability === 'limited' ? 'LIMITED SPOTS' : 'ROSTER CLOSED'}</span>}{account.account_type === 'player' && <span className={account.availability === 'open' ? 'availability-badge open' : account.availability === 'limited' ? 'availability-badge limited' : 'availability-badge not_looking'}>{account.availability === 'open' ? 'OPEN TO OPPORTUNITIES' : account.availability === 'limited' ? 'LIMITED AVAILABILITY' : 'NOT LOOKING'}</span>}<p>{account.headline || [account.game, ...account.roles].filter(Boolean).join(' · ') || (account.account_type === 'team' ? 'Esports team' : 'Esports player')}</p><small>{[account.city, account.country_code].filter(Boolean).join(', ') || 'Location not listed'} · @{account.handle}</small><a className="directory-message" href={`/messages?with=${encodeURIComponent(account.id)}`}>Message ↗</a></div></article>)}</div>}
  </div>
}
function AuthModal({ mode, message, messageSuccess, busy, confirmationEmail, signupType, loginRole, onLoginRoleChange, onSignupTypeChange, onResend, onContinueAfterVerification, onSubmit, onClose, onSwitch, onSignup }: { mode: AuthMode; message: string; messageSuccess: boolean; busy: boolean; confirmationEmail: string; signupType: AccountType; loginRole: LoginRole; onLoginRoleChange: (value: LoginRole) => void; onSignupTypeChange: (value: AccountType) => void; onResend: () => void | Promise<void>; onContinueAfterVerification: () => void | Promise<void>; onSubmit: (event: FormEvent<HTMLFormElement>) => void | Promise<void>; onClose: () => void; onSwitch: () => void; onSignup: () => void }) {
  const [passwordDraft, setPasswordDraft] = useState('')
  const title = confirmationEmail ? 'Check your inbox.' : mode === 'signup' ? 'Enter the arena.' : mode === 'recovery' ? 'Reset your password.' : 'Welcome back.'
  const action = mode === 'signup' ? 'Create account ↗' : mode === 'recovery' ? 'Send reset link ↗' : 'Sign in ↗'
  return <div className="modal" role="presentation"><form onSubmit={onSubmit} aria-label={title} role="dialog" aria-modal="true">
    <button type="button" className="close" onClick={onClose} aria-label="Close">×</button><p className="eyebrow">ARCANIX ACCOUNT</p><h2>{title}</h2>
    {mode === 'signup' && !confirmationEmail && <>
      <fieldset className="account-type-field"><legend>CHOOSE YOUR ARENA ROLE</legend><div className="account-type-switch"><button type="button" aria-pressed={signupType === 'player'} className={signupType === 'player' ? 'selected' : ''} onClick={() => onSignupTypeChange('player')}>◉ Player</button><button type="button" aria-pressed={signupType === 'team'} className={signupType === 'team' ? 'selected' : ''} onClick={() => onSignupTypeChange('team')}>⌘ Team / Organization</button></div><input type="hidden" name="account_type" value={signupType} /><small>{signupType === 'team' ? 'Build a roster profile and discover players.' : 'Show your game, role, rank, and highlights to teams.'}</small></fieldset>
      <label>{signupType === 'team' ? 'TEAM / ORGANIZATION NAME' : 'PLAYER NAME'}<input name="name" autoComplete="name" maxLength={100} required /></label>
      <label>USERNAME<input name="handle" autoComplete="username" minLength={3} maxLength={30} pattern="[A-Za-z0-9_]{3,30}" required /><small>3–30 letters, numbers, or underscores. Slurs and offensive terms are blocked.</small></label>
      <label className="discovery-consent"><input type="checkbox" name="discoverable" defaultChecked /><span>Show my {signupType === 'team' ? 'team' : 'player'} profile in discovery after email verification.<small>You can switch this off anytime in your profile.</small></span></label>
    </>}
    {mode === 'login' && !confirmationEmail && <fieldset className="account-type-field login-role-field"><legend>SIGN IN AS</legend><div className="account-type-switch login-role-switch">{(['player', 'team', 'admin'] as const).map((role) => <button type="button" aria-pressed={loginRole === role} className={loginRole === role ? 'selected' : ''} onClick={() => onLoginRoleChange(role)} key={role}>{role === 'player' ? '◉ Player' : role === 'team' ? '⌘ Team' : '⬡ Admin'}</button>)}</div><input type="hidden" name="login_role" value={loginRole} /><small>{loginRole === 'admin' ? 'Admin access is invite-only and managed by the Arcanix owner. There is no public admin sign-up.' : `Sign in to your existing ${loginRole} account.`}</small></fieldset>}
    {!confirmationEmail && <label>EMAIL<input name="email" type="email" autoComplete="email" maxLength={254} required />{mode === 'signup' && <small>Use an inbox you can open. Your account stays locked until you verify this address.</small>}</label>}
    {!confirmationEmail && mode !== 'recovery' && <label>PASSWORD<input name="password" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength={mode === 'signup' ? 10 : 8} maxLength={72} onChange={(event) => setPasswordDraft(event.target.value)} required />{mode === 'signup' && <><small>Required for new passwords:</small><div className="password-checklist" aria-label="Password requirements">{passwordChecks.map((check) => <span className={check.valid(passwordDraft) ? 'met' : ''} key={check.label}><i>{check.valid(passwordDraft) ? '✓' : '○'}</i>{check.label}</span>)}</div></>}</label>}
    {mode === 'signup' && !confirmationEmail && <label>CONFIRM PASSWORD<input name="password_confirmation" type="password" autoComplete="new-password" minLength={10} maxLength={72} required /></label>}
    {confirmationEmail && <div className="verification-pending"><strong>ACCOUNT PENDING — VERIFY EMAIL TO CONTINUE</strong><p>We sent a link to <b>{confirmationEmail}</b>. Check Inbox and Spam. Until you click it, the account cannot browse, post, message, or appear to teams.</p></div>}
    {message && <p className={messageSuccess ? 'message success' : 'message'} role="status">{message}</p>}
    {confirmationEmail && <div className="verification-actions"><button className="cta" type="button" onClick={() => void onContinueAfterVerification()} disabled={busy}>I’ve verified — continue ↗</button><button className="plain" type="button" onClick={() => void onResend()} disabled={busy}>Resend verification email</button></div>}
    {!confirmationEmail && <button className="cta" type="submit" disabled={busy}>{busy ? 'Please wait…' : action}</button>}
    {!confirmationEmail && mode === 'login' && <button className="plain" type="button" onClick={onSwitch}>Forgot your password?</button>}
    {!confirmationEmail && <button className="plain" type="button" onClick={mode === 'login' ? onSignup : onSwitch}>{mode === 'signup' ? 'Already have an account? Sign in' : mode === 'login' ? 'New here? Create an account' : 'Back to sign in'}</button>}
  </form></div>
}
