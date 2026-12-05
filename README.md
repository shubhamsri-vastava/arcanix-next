# Arcanix

The professional network for esports players, teams, and opportunities. Built with Next.js, Firebase Authentication and Cloud Firestore.

## Local setup

1. Create a Firebase Web app and enable Email/Password Authentication and Cloud Firestore.
2. Copy `.env.example` to `.env.local` and add the web app settings from Firebase Console → Project settings → Your apps.
3. Add the local and deployed domains to Firebase Authentication → Settings → Authorized domains.
4. In Authentication → Templates, set the custom action URL to `https://<your-domain>/auth/callback` so Arcanix can render verification and password-reset screens.
5. Run `pnpm install`, `pnpm dev`, then open `http://localhost:3000`.

Deploy Firestore rules and indexes with `pnpm firebase:deploy-rules`. Arcanix uses Firebase Authentication and Firestore on the Spark plan; Cloudinary stores post photos and videos.

## Player feed media

The home page includes the public player feed. Verified players can publish text and up to four photos or videos. Photos may be JPG, PNG, WebP, or AVIF (12 MB max each); video may be MP4, WebM, or MOV (50 MB max each). Upload progress, local previews, and clear retry errors are shown. The feed stores Cloudinary's secure URL, asset/public IDs, type, format, dimensions, byte count, and video duration with each Firestore post. Likes and comments are stored in per-post subcollections and limited by Firestore rules. Cloudinary delivery URLs are public, so Firestore rules reject media on private posts; publish only media you are comfortable making public. Text-only posts may be private.

Configure Cloudinary in the deployment environment with `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, and `CLOUDINARY_SIGNED_UPLOAD_PRESET`. Create a **signed** upload preset that permits only `jpg,jpeg,png,webp,avif,mp4,webm,mov` and caps files at 50 MB. The server signs uploads into each verified player's own `arcanix/{uid}/posts` folder. Set the API secret only as a server-side Vercel Environment Variable; never use a `NEXT_PUBLIC_` prefix. Arcanix verifies the Firebase ID token before issuing a Cloudinary upload signature. Client checks improve feedback, while the signed preset and Firestore rules enforce the important boundaries.

Until Cloudinary variables and a signed preset are configured, the composer remains available but media publishing returns a clear setup error. Text-only posting works through Firebase.

## Data model

- `users/{uid}` stores public player-card fields and account visibility.
- `users/{uid}/skills`, `achievements`, and `experience` store profile sections.
- `usernames/{handle}` reserves unique handles transactionally.
- `posts/{postId}` stores player updates and visibility.
- Security rules require verified sign-in for discovery and enforce owner writes and profile visibility.

The previous Supabase database design files are retained under `docs/database` as migration history; the running app no longer imports Supabase.

## Vercel preview

The Firebase migration branch is `codex/firebase-migration`. Its Vercel Preview environment uses the Firebase Web app configuration for `arcanix-bd611`; these values are public client configuration, not Admin credentials. Keep Firebase Admin credentials out of this client app. Add the deployed preview hostname to Firebase Authentication → Settings → Authorized domains, and configure the Email address verification and Password reset templates to use `https://<preview-host>/auth/callback`. Deploy Firestore rules and indexes with `pnpm firebase:deploy-rules` after authenticating the Firebase CLI. This migration starts Firebase without importing existing Supabase accounts or profile data. Move production only after Firestore rules/indexes and Firebase Auth domains/templates are deployed and verified.

