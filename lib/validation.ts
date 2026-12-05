const blockedHandleStarts = [
  'motherfucker', 'fuck', 'shit', 'bitch', 'cunt', 'dick', 'pussy', 'whore', 'slut', 'asshole', 'bastard', 'nigger', 'faggot',
]

function containsBlockedTerm(value: string) {
  const normalized = value.toLowerCase().replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't')
  const parts = normalized.split(/[^a-z0-9]+/).filter(Boolean)
  return parts.some((part) => blockedHandleStarts.some((word) => part.startsWith(word)))
}

export function usernameIssue(handle: string): string | null {
  if (!/^[a-z0-9_]{3,30}$/.test(handle)) return 'Use 3–30 lowercase letters, numbers, or underscores.'
  if (containsBlockedTerm(handle)) {
    return 'Choose a respectful username. Offensive words and slurs are not allowed.'
  }
  return null
}

export function displayNameIssue(name: string): string | null {
  if (!name.trim() || name.length > 100) return 'Enter a name between 1 and 100 characters.'
  if (containsBlockedTerm(name)) return 'Choose a respectful player or team name.'
  return null
}

export const passwordChecks = [
  { label: '10–72 characters', valid: (value: string) => value.length >= 10 && value.length <= 72 },
  { label: 'One uppercase letter', valid: (value: string) => /[A-Z]/.test(value) },
  { label: 'One lowercase letter', valid: (value: string) => /[a-z]/.test(value) },
  { label: 'One number', valid: (value: string) => /\d/.test(value) },
  { label: 'One symbol, for example ! or #', valid: (value: string) => /[^A-Za-z0-9]/.test(value) },
]

export function passwordIssue(password: string): string | null {
  return passwordChecks.every((check) => check.valid(password)) ? null : 'Meet every password requirement shown below.'
}
