import { collection, doc, getDoc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, where, writeBatch, type Unsubscribe } from 'firebase/firestore'
import { createDb } from './client'

export type Conversation = { id: string; otherUid: string; lastMessage: string; updatedAt: Date | null }
export type DirectMessage = { id: string; senderId: string; body: string; createdAt: Date | null }

const db = () => createDb()
const orderedParticipants = (left: string, right: string) => [left, right].sort()
const conversationRef = (id: string) => doc(db(), 'conversations', id)

export async function openConversation(uid: string, otherUid: string) {
  if (!uid || !otherUid || uid === otherUid) throw new Error('Choose another player or team to message.')
  const id = orderedParticipants(uid, otherUid).join('_')
  const ref = conversationRef(id)
  const existing = await getDoc(ref)
  if (!existing.exists()) {
    await setDoc(ref, { participants: orderedParticipants(uid, otherUid), lastMessage: '', createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
  }
  return id
}

export function watchConversations(uid: string, onRows: (rows: Conversation[]) => void, onError: () => void): Unsubscribe {
  const inboxQuery = query(collection(db(), 'conversations'), where('participants', 'array-contains', uid), limit(60))
  return onSnapshot(inboxQuery, (snapshot) => {
    const rows = snapshot.docs.map((item) => {
      const data = item.data()
      return { id: item.id, otherUid: (data.participants as string[]).find((participant) => participant !== uid) ?? '', lastMessage: String(data.lastMessage ?? ''), updatedAt: data.updatedAt?.toDate?.() ?? null }
    }).sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0))
    onRows(rows)
  }, onError)
}

export function watchMessages(id: string, onRows: (rows: DirectMessage[]) => void, onError: () => void): Unsubscribe {
  const messagesQuery = query(collection(db(), 'conversations', id, 'messages'), orderBy('createdAt', 'asc'), limit(100))
  return onSnapshot(messagesQuery, (snapshot) => onRows(snapshot.docs.map((item) => {
    const data = item.data()
    return { id: item.id, senderId: String(data.senderId ?? ''), body: String(data.body ?? ''), createdAt: data.createdAt?.toDate?.() ?? null }
  })), onError)
}

export async function sendDirectMessage(id: string, uid: string, body: string) {
  const text = body.trim()
  if (!text || text.length > 2000) throw new Error('Messages must be between 1 and 2,000 characters.')
  const batch = writeBatch(db())
  const conversation = conversationRef(id)
  batch.set(doc(collection(db(), 'conversations', id, 'messages')), { senderId: uid, body: text, createdAt: serverTimestamp() })
  batch.update(conversation, { lastMessage: text.slice(0, 240), updatedAt: serverTimestamp() })
  await batch.commit()
}
