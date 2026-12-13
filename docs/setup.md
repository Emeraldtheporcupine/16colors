# 16 Colors — infrastructure setup

Everything runs on free tiers. The client's accounts needed:

| Service | What to create | Cost |
| --- | --- | --- |
| Cloudflare | 1 Worker, 1 R2 bucket, 1 D1 database, R2 API token | $0 (free plan) |
| Google Cloud | OAuth consent screen + Web OAuth client ID | $0 |
| Stripe | Account + secret key + webhook endpoint | $0 (2.9%+30¢/sale) |
| GitHub | This repo (already exists) + repo secrets + a PAT | $0 |

## 1. Cloudflare

```sh
npx wrangler login
npx wrangler d1 create sixteen-colors        # -> paste database_id into wrangler.jsonc
npx wrangler r2 bucket create sixteen-colors
```

R2 API token (for presigned uploads + GitHub Action): Cloudflare dashboard →
R2 → Manage R2 API Tokens → create token with Object Read & Write on the bucket.
Note the Access Key ID, Secret, and Account ID.

## 2. Google OAuth

Google Cloud console → APIs & Services → OAuth consent screen (External) →
Credentials → Create OAuth Client ID (Web application). Authorized origins:

- `http://localhost:4321` (dev)
- `https://16colors.com` (prod)
- `https://sixteen-colors.<account>.workers.dev` (staging/workers domain)

Put the client ID in `wrangler.jsonc` vars **and** `.dev.vars`.

## 3. Stripe

Dashboard → Developers → API keys → secret key.
Dashboard → Developers → Webhooks → Add endpoint:
`https://16colors.com/api/stripe-hook`, event `checkout.session.completed`
→ note the signing secret. Use test keys until launch.

## 4. Secrets

Copy `.dev.vars.example` → `.dev.vars` for local dev.
For production, run each:

```sh
wrangler secret put STRIPE_SECRET_KEY
wrangler secret put STRIPE_WEBHOOK_SECRET
wrangler secret put R2_ACCESS_KEY_ID
wrangler secret put R2_SECRET_ACCESS_KEY
wrangler secret put JOB_CALLBACK_SECRET   # any random string: openssl rand -hex 32
wrangler secret put GH_TOKEN              # PAT with repo scope (client/owner must create)
wrangler secret put R2_ACCOUNT_ID
```

And set `GOOGLE_CLIENT_ID`, `GH_REPO`, `R2_ACCOUNT_ID`, `SITE_URL` in
`wrangler.jsonc` vars.

## 5. GitHub repo secrets (repo owner/admin must add — collaborators can't)

Settings → Secrets and variables → Actions:

- `R2_ACCOUNT_ID`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`

The `transcode.yml` workflow triggers via `repository_dispatch` — no secrets
beyond those three.

## 6. Database + first admin

```sh
npm run db:migrate:local -- migrations/0001_init.sql   # local
npm run db:seed:local                                   # local seed data
npm run db:migrate -- migrations/0001_init.sql          # prod
npm run db:seed                                         # prod seed (replace w/ real catalog)
```

Make yourself admin after first Google sign-in:

```sh
wrangler d1 execute sixteen-colors --remote \
  --command "UPDATE users SET is_admin = 1 WHERE email = 'you@example.com'"
```

## 7. Deploy + domain

```sh
npm run deploy        # astro build && wrangler deploy
```

Then attach `16colors.com` as a custom domain on the Worker (dashboard →
Workers → sixteen-colors → Settings → Domains). Turn OFF GitHub Pages for
this repo once the cutover happens.

## Local dev

```sh
cp .dev.vars.example .dev.vars   # fill in
npm run db:seed:local            # one-time local DB
npm run dev                      # astro dev (platformProxy gives real D1/R2 bindings)
# or: npm run preview            # wrangler dev on the built worker
```

Seed previews play `/sample-preview.mp3` (bundled) until real previews exist in R2.
