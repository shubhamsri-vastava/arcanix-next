# Arcanix

The professional network for esports players, teams, and opportunities. Built with Next.js, Firebase Authentication and Cloud Firestore.

## Local setup

1. Create a Firebase Web app and enable Email/Password Authentication and Cloud Firestore.
2. Copy `.env.example` to `.env.local` and add the web app settings from Firebase Console → Project settings → Your apps.
3. Add the local and deployed domains to Firebase Authentication → Settings → Authorized domains.
4. In Authentication → Templates, set the custom action URL to `https://<your-domain>/auth/callback` so Arcanix can render verification and password-reset screens.
5. Run `pnpm install`, `pnpm dev`, then open `http://localhost:3000`.

Deploy Firestore rules and indexes with `pnpm firebase:deploy-rules`. This Spark-plan build uses Auth and Firestore only; avatar and media uploads are intentionally disabled.

## Data model

- `users/{uid}` stores public player-card fields and account visibility.
- `users/{uid}/skills`, `achievements`, and `experience` store profile sections.
- `usernames/{handle}` reserves unique handles transactionally.
- `posts/{postId}` stores player updates and visibility.
- Security rules require verified sign-in for discovery and enforce owner writes and profile visibility.

The previous Supabase database design files are retained under `docs/database` as migration history; the running app no longer imports Supabase.

## Vercel preview

The Firebase migration branch is `codex/firebase-migration`. Its Vercel Preview environment uses the Firebase Web app configuration for `arcanix-bd611`; these values are public client configuration, not Admin credentials. Keep Firebase Admin credentials out of this client app. Add the deployed preview hostname to Firebase Authentication → Settings → Authorized domains, and configure the Email address verification and Password reset templates to use `https://<preview-host>/auth/callback`. Deploy Firestore rules and indexes with `pnpm firebase:deploy-rules` after authenticating the Firebase CLI. This migration starts Firebase without importing existing Supabase accounts or profile data. Move production only after Firestore rules/indexes and Firebase Auth domains/templates are deployed and verified.

