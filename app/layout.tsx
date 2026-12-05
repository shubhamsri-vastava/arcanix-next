import type { Metadata } from 'next'
import './globals.css'
import './network-polish.css'
import './neon-arena.css'
import { ArenaSoundtrack } from '@/components/arena-soundtrack'

export const metadata: Metadata = {
  title: 'Arcanix — Find your squad',
  description: 'The professional network for esports players and teams.',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}<ArenaSoundtrack /></body></html>
}
