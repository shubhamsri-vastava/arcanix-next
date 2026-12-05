import { createUserWithEmailAndPassword, sendEmailVerification, updateProfile as updateAuthProfile } from 'firebase/auth'
import { addDoc, collection, deleteDoc, deleteField, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, updateDoc, where, type Unsubscribe } from 'firebase/firestore'
import { createAuth, createDb } from './client'
import { displayNameIssue, usernameIssue } from '@/lib/validation'

export const gameCatalog = ['Apex Legends', 'BGMI', 'Call of Duty', 'Counter-Strike 2', 'Dota 2', 'Fortnite', 'League of Legends', 'Overwatch 2', 'Rocket League', 'Valorant']
const db = () => createDb()
const userRef = (id: string) => doc(db(), 'users', id)
const child = (uid: string, name: string) => collection(db(), 'users', uid, name)
export type PlayerData = { id: string; accountType: 'player' | 'team'; handle: string; displayName: string; headline: string | null; bio: string | null; city: string | null; countryCode: string | null; isDiscoverable: boolean; profileVisibility: 'public' | 'members' | 'private'; primaryGameId: string; primaryRole: string; rankLabel: string; availability: string; avatarPath: string; skills: Array<{ id: string; gameId: string; roleName: string; rankLabel: string; yearsExperience: number | null }>; achievements: Array<{ id: string; title: string; issuer: string | null; placement: string | null; achievedOn: string | null }>; experience: Array<{ id: string; title: string; teamName: string | null; description: string | null; startedOn: string | null; endedOn: string | null; isCurrent: boolean }> }

export async function createPlayerAccount(email: string, password: string, displayName: string, handle: string, accountType: 'player' | 'team' = 'player', isDiscoverable = true) {
  const auth = createAuth()
  const credential = await createUserWithEmailAndPassword(auth, email, password)
  try {
    await updateAuthProfile(credential.user, { displayName })
    // Use Firebase's built-in action handler so Vercel preview hostnames do not
    // fail with auth/unauthorized-continue-uri during account creation.
    await sendEmailVerification(credential.user)
    await runTransaction(db(), async (tx) => {
      const username = doc(db(), 'usernames', handle)
      if ((await tx.get(username)).exists()) throw new Error('handle-taken')
      tx.set(username, { uid: credential.user.uid, createdAt: serverTimestamp() })
      tx.set(userRef(credential.user.uid), { accountType, handle, displayName, headline: null, bio: null, city: null, countryCode: null, isDiscoverable: false, pendingDiscoverable: isDiscoverable, emailVerified: false, profileVisibility: 'public', isSuspended: false, primaryGameId: '', primaryRole: '', rankLabel: '', availability: 'open', avatarPath: '', createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
    })
    return credential.user
  } catch (error) {
    await credential.user.delete().catch(() => undefined)
    throw error
  }
}

export async function activateVerifiedProfile(uid: string) {
  const ref = userRef(uid)
  const snapshot = await getDoc(ref)
  if (!snapshot.exists()) return
  const data = snapshot.data()
  if (data.emailVerified === true && !('pendingDiscoverable' in data)) return
  const update: Record<string, unknown> = { emailVerified: true, updatedAt: serverTimestamp() }
  if ('pendingDiscoverable' in data) {
    update.isDiscoverable = data.pendingDiscoverable === true
    update.pendingDiscoverable = deleteField()
  }
  await updateDoc(ref, update)
}

export async function loadPlayer(uid: string): Promise<PlayerData | null> {
  const snapshot = await getDoc(userRef(uid))
  if (!snapshot.exists()) return null
  const data = snapshot.data()
  const [skills, achievements, experience] = await Promise.all(['skills', 'achievements', 'experience'].map((name) => getDocs(query(child(uid, name), orderBy(name === 'skills' ? 'isPrimary' : 'createdAt', 'desc'))).catch(() => null)))
  const rows = (value: typeof skills) => value?.docs.map((row) => ({ id: row.id, ...row.data() })) ?? []
  return { id: uid, accountType: data.accountType === 'team' ? 'team' as const : 'player' as const, handle: data.handle, displayName: data.displayName, headline: data.headline ?? null, bio: data.bio ?? null, city: data.city ?? null, countryCode: data.countryCode ?? null, isDiscoverable: data.isDiscoverable === true, profileVisibility: data.profileVisibility ?? 'public', primaryGameId: data.primaryGameId ?? '', primaryRole: data.primaryRole ?? '', rankLabel: data.rankLabel ?? '', availability: data.availability ?? 'open', avatarPath: data.avatarPath ?? '', skills: rows(skills) as PlayerData['skills'], achievements: rows(achievements) as PlayerData['achievements'], experience: rows(experience) as PlayerData['experience'] }
}

export async function loadDirectory(uid: string) {
  const snapshot = await getDocs(query(collection(db(), 'users'), where('emailVerified', '==', true), where('isDiscoverable', '==', true), where('profileVisibility', '==', 'public'), where('isSuspended', '==', false), orderBy('updatedAt', 'desc'), limit(48)))
  return snapshot.docs.filter((row) => row.id !== uid && !usernameIssue(String(row.data().handle ?? '')) && !displayNameIssue(String(row.data().displayName ?? ''))).map((row) => {
    const data = row.data()
    return { id: row.id, accountType: data.accountType === 'team' ? 'team' as const : 'player' as const, handle: data.handle, displayName: data.displayName, headline: data.headline ?? null, city: data.city ?? null, countryCode: data.countryCode ?? null, game: data.primaryGameId ?? '', availability: data.availability ?? 'open', roles: data.primaryRole ? [data.primaryRole] : [] }
  })
}

export async function savePlayer(uid: string, fields: Record<string, unknown>) { await updateDoc(userRef(uid), { ...fields, updatedAt: serverTimestamp() }) }
export async function saveCompetitive(uid: string, fields: Record<string, unknown>) { await savePlayer(uid, fields) }
export async function addPlayerItem(uid: string, group: 'skills' | 'achievements' | 'experience', fields: Record<string, unknown>) { const ref = doc(child(uid, group)); await setDoc(ref, { ...fields, createdAt: serverTimestamp() }); return ref.id }
export async function removePlayerItem(uid: string, group: 'skills' | 'achievements' | 'experience', id: string) { await deleteDoc(doc(db(), 'users', uid, group, id)) }
export async function claimHandle(uid: string, currentHandle: string, nextHandle: string, fields: Record<string, unknown>) {
  await runTransaction(db(), async (tx) => {
    const next = doc(db(), 'usernames', nextHandle)
    const existing = await tx.get(next)
    if (nextHandle !== currentHandle && existing.exists()) throw new Error('handle-taken')
    tx.set(next, { uid, createdAt: serverTimestamp() })
    if (nextHandle !== currentHandle) tx.delete(doc(db(), 'usernames', currentHandle))
    tx.update(userRef(uid), { ...fields, handle: nextHandle, updatedAt: serverTimestamp() })
  })
}

export type PostMedia = { url: string; publicId: string; assetId: string; resourceType: 'image' | 'video'; format: string; bytes: number; width: number | null; height: number | null; duration: number | null }

export function createPostDraft(uid: string, body: string, visibility: string, media: PostMedia[] = []) {
  const post = doc(collection(db(), 'posts'))
  return setDoc(post, { authorId: uid, body, visibility, media, createdAt: serverTimestamp(), deletedAt: null }).then(() => post.id)
}

export type RecruitmentRequest = {
  id: string
  teamId: string
  teamName: string
  teamHandle: string
  playerId: string
  playerName: string
  playerHandle: string
  game: string
  role: string
  message: string
  status: 'pending' | 'accepted' | 'declined'
  createdAt: Date | null
}

export function watchRecruitmentRequests(uid: string, accountType: 'player' | 'team', onRows: (rows: RecruitmentRequest[]) => void, onError: () => void): Unsubscribe {
  const ownerField = accountType === 'team' ? 'teamId' : 'playerId'
  const requests = query(collection(db(), 'recruitmentRequests'), where(ownerField, '==', uid), orderBy('createdAt', 'desc'), limit(50))
  return onSnapshot(requests, (snapshot) => onRows(snapshot.docs.map((item) => {
    const data = item.data()
    return {
      id: item.id,
      teamId: String(data.teamId ?? ''), teamName: String(data.teamName ?? 'Esports team'), teamHandle: String(data.teamHandle ?? ''),
      playerId: String(data.playerId ?? ''), playerName: String(data.playerName ?? 'Player'), playerHandle: String(data.playerHandle ?? ''),
      game: String(data.game ?? ''), role: String(data.role ?? ''), message: String(data.message ?? ''),
      status: data.status === 'accepted' || data.status === 'declined' ? data.status : 'pending',
      createdAt: data.createdAt?.toDate?.() ?? null,
    }
  })), onError)
}

export async function sendRecruitmentRequest(input: Omit<RecruitmentRequest, 'id' | 'status' | 'createdAt'>) {
  const requests = collection(db(), 'recruitmentRequests')
  const existing = await getDocs(query(requests, where('teamId', '==', input.teamId), where('playerId', '==', input.playerId), limit(1)))
  const current = existing.docs[0]
  if (current && current.data().status !== 'declined') {
    throw new Error(current.data().status === 'accepted' ? 'This player already accepted your recruitment request.' : 'Your team already has an open request with this player.')
  }
  if (current) {
    await updateDoc(current.ref, { game: input.game, role: input.role, message: input.message, status: 'pending', updatedAt: serverTimestamp() })
    return current.id
  }
  const created = await addDoc(requests, { ...input, status: 'pending', createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
  return created.id
}

export async function respondToRecruitmentRequest(requestId: string, status: 'accepted' | 'declined') {
  await updateDoc(doc(db(), 'recruitmentRequests', requestId), { status, updatedAt: serverTimestamp() })
}

