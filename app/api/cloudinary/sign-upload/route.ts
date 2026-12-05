import { createHash, randomUUID } from 'node:crypto'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
const VIDEO_TYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime'])
const MAX_IMAGE_BYTES = 12 * 1024 * 1024
const MAX_VIDEO_BYTES = 50 * 1024 * 1024

function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: Request) {
  const bearer = request.headers.get('authorization')
  const idToken = bearer?.startsWith('Bearer ') ? bearer.slice(7) : ''
  const firebaseApiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME
  const apiKey = process.env.CLOUDINARY_API_KEY
  const apiSecret = process.env.CLOUDINARY_API_SECRET
  const uploadPreset = process.env.CLOUDINARY_SIGNED_UPLOAD_PRESET

  if (!idToken || !firebaseApiKey) return jsonError('Sign in with a verified Arcanix account to upload media.', 401)
  if (!cloudName || !apiKey || !apiSecret || !uploadPreset) return jsonError('Media uploads are not configured yet. Please try again later.', 503)

  let userId = ''
  try {
    const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${firebaseApiKey}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }), cache: 'no-store',
    })
    if (!response.ok) return jsonError('Your session expired. Sign in again to upload.', 401)
    const identity = await response.json() as { users?: Array<{ localId?: string; emailVerified?: boolean }> }
    const account = identity.users?.[0]
    if (!account?.localId || !account.emailVerified) return jsonError('Verify your email before uploading media.', 403)
    userId = account.localId
  } catch {
    return jsonError('Could not verify your Arcanix session. Try again.', 503)
  }

  let input: { contentType?: unknown; size?: unknown }
  try { input = await request.json() as typeof input } catch { return jsonError('Invalid upload request.', 400) }
  const type = typeof input.contentType === 'string' ? input.contentType : ''
  const size = typeof input.size === 'number' ? input.size : 0
  const resourceType = IMAGE_TYPES.has(type) ? 'image' : VIDEO_TYPES.has(type) ? 'video' : ''
  if (!resourceType) return jsonError('Use a JPG, PNG, WebP, AVIF, MP4, WebM, or MOV file.', 415)
  const maxBytes = resourceType === 'image' ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES
  if (!Number.isSafeInteger(size) || size < 1 || size > maxBytes) return jsonError(`This ${resourceType} exceeds the ${resourceType === 'image' ? '12 MB' : '50 MB'} limit.`, 413)

  const timestamp = Math.floor(Date.now() / 1000)
  const folder = `arcanix/${userId}/posts`
  const publicId = randomUUID()
  const signedFields = { folder, overwrite: 'false', public_id: publicId, timestamp: String(timestamp), upload_preset: uploadPreset }
  const payload = Object.entries(signedFields).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key}=${value}`).join('&')
  const signature = createHash('sha1').update(`${payload}${apiSecret}`).digest('hex')

  return Response.json({ cloudName, apiKey, resourceType, params: signedFields, signature }, { headers: { 'Cache-Control': 'no-store' } })
}
