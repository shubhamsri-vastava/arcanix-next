import type { Metadata } from 'next'
import './globals.css'
import './network-polish.css'
import './neon-arena.css'
import './recruitment.css'
import './ux-polish.css'
import './actionable.css'
import { ArenaSoundtrack } from '@/components/arena-soundtrack'
import { ArenaMotion } from '@/components/arena-motion'

export const metadata: Metadata = {
  title: 'Arcanix — Find your squad',
  description: 'The professional network for esports players and teams.',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}<ArenaMotion /><ArenaSoundtrack /></body></html>
}
