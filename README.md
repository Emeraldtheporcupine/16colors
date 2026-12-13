# 16 Colors — pixel music store

Sells game music (FLAC + MP3) from 16colors.com. Pixel-art storefront:
systems → albums (games/themes) → tracks with 15-second previews.

## Stack

- **Astro** (SSR) on a single **Cloudflare Worker** (static assets + API)
- **D1** — systems, albums, tracks, users, sessions, orders, entitlements, jobs
- **R2** — private bucket: `flac/` masters, `mp3/` full tracks, `previews/` 15s clips, `covers/`, `incoming/` uploads
- **Google sign-in** only (ID token verified in the Worker, D1-backed sessions, HttpOnly cookie)
- **Stripe Checkout** + webhook → entitlements → gated download endpoint (streams from R2; every request re-authed)
- **GitHub Actions** transcodes uploads: FLAC → middle-15s 96kbps preview + full 320k MP3 (see `.github/workflows/transcode.yml`)

## Commands

```sh
npm run dev            # astro dev (local D1/R2 via platform proxy)
npm run build          # -> dist/_worker.js + assets
npm run preview        # wrangler dev on the built worker
npm run deploy         # build + wrangler deploy
npm run db:seed:local  # local schema + seed catalog
npm run check          # astro check + tsc
```

## Layout

```
src/
  layouts/Base.astro      nav, footer, fonts, global scripts
  components/             Cover, AlbumCard, TrackRow, PreviewBar
  pages/                  /, /system/[slug], /album/[slug], /new, /cart,
                          /library, /login, /checkout/*, /admin, /api/*
  lib/                    auth, catalog, stripe, r2, types, cart, player
  styles/pixel.css        Sweetie-16 design system
migrations/0001_init.sql  D1 schema
seed.sql                  mockup demo catalog
docs/setup.md             account/key provisioning checklist
```

## Flow notes

- **Preview** is public (`GET /api/preview/:id` streams the 15s MP3).
- **Downloads** (`GET /api/download/:id?format=flac|mp3`) require session +
  entitlement; files stream through the Worker so URLs can't be shared.
- **Admin** (`/admin`, `users.is_admin`): create albums/tracks, presigned-PUT
  FLAC upload straight to R2, then `repository_dispatch` → GitHub Action →
  HMAC-signed callback marks the track `ready`.
