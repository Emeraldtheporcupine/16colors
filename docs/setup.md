# 16 Colors — infrastructure setup

Everything runs on free tiers, and **the client never needs to clone the repo** —
every step below is a web console/dashboard, plus a couple of file edits that can
be done in GitHub's web editor. Deploys happen automatically via GitHub Actions.

| Service | What to create | Cost |
| --- | --- | --- |
| Cloudflare | 1 Worker (auto-created on first deploy), 1 R2 bucket, 1 D1 database, R2 API token, Cloudflare API token | $0 (free plan) |
| Google Cloud | OAuth consent screen + Web OAuth client ID | $0 |
| Stripe | Account + secret key + webhook endpoint | $0 (2.9%+30¢/sale) |
| GitHub | Repo secrets + a PAT | $0 |

## 1. Cloudflare (dashboard)

- **D1**: Dashboard → Workers & Pages → D1 SQL Database → Create → name `16_colors`.
  Copy the **database ID** shown on its page.
- **R2**: Dashboard → R2 → Create bucket → name `sixteen-colors`.
- **R2 CORS** (required — browsers PUT uploads straight to R2):
  `CLOUDFLARE_API_TOKEN=<cfat> npx wrangler r2 bucket cors set sixteen-colors --file r2-cors.json`
  (the dashboard's CORS editor is buggy; the CLI path is reliable).
  Without it, admin uploads fail with "Failed to fetch".
- **R2 API token** (for presigned uploads + the transcode Action):
  R2 → Manage R2 API Tokens → Create API token → Object Read & Write, this bucket.
  Note the **Access Key ID**, **Secret Access Key**, and **Account ID** (dashboard URL also shows it).
- **Cloudflare API token** (for CI deploys): My Profile → API Tokens →
  "Edit Cloudflare Workers" template → create. Note it + the Account ID.

## 2. Google OAuth

OAuth client IDs live in **Google Cloud Console** — not Firebase (though a
Firebase project IS a Google Cloud project; one you already made works —
just pick it in the project dropdown).

Direct link: <https://console.cloud.google.com/apis/credentials>

1. Configure the **OAuth consent screen** when prompted → External →
   app name + support email is all that's required.
2. Credentials → **+ Create Credentials → OAuth client ID** → Web application.
3. Authorized JavaScript origins:
   - `http://localhost:4321` (dev)
   - `https://16colors.com` (prod)
   - `https://sixteen-colors.<account>.workers.dev` (workers domain)
4. Copy the **Client ID**.

Note: the consent screen starts in "Testing" mode (100-user cap, unverified
warning). Click **Publish app** before launch — still free, no review needed
for basic sign-in scopes.

## 3. Stripe

Dashboard → Developers → API keys → **secret key**.
Dashboard → Developers → Webhooks → Add endpoint:
`https://16colors.com/api/stripe-hook`, event `checkout.session.completed`
→ note the **signing secret**. Use test keys until launch.

## 4. Repo secrets (GitHub web UI — repo admin only)

Repo → Settings → Secrets and variables → Actions → New repository secret:

| Secret | Value |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | from step 1 (CI deploys) |
| `CLOUDFLARE_ACCOUNT_ID` | from step 1 |
| `R2_ACCOUNT_ID` | Cloudflare account ID (transcode Action) |
| `R2_ACCESS_KEY_ID` | from step 1 |
| `R2_SECRET_ACCESS_KEY` | from step 1 |

## 5. Worker secrets (Cloudflare dashboard)

Workers & Pages → sixteen-colors → Settings → Variables and Secrets →
add as **secrets** (they exist after the first CI deploy; or create the Worker
manually first):

- `STRIPE_SECRET_KEY` — a **restricted key** is enough: grant
  *Checkout → Checkout Sessions → Write* only (test-mode key while testing)
- `STRIPE_WEBHOOK_SECRET` — from the webhook endpoint (**Snapshot** payload
  style, event `checkout.session.completed`)
- `CHECKOUT_GATE` — optional pre-launch gate: while set, checkout only works
  via `https://16colors.com/cart?gate=<value>` (visitors without the flag see
  "checkout opens soon"). Unset it when Stripe goes live.
- `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ACCOUNT_ID`
- `JOB_CALLBACK_SECRET` — any random string (e.g. `openssl rand -hex 32`)
- `GH_TOKEN` — a fine-grained GitHub PAT minted by the **repo owner**:
  resource owner `Emeraldtheporcupine`, repo access = `16colors` only,
  Repository permissions → **Contents: Read and write** (this is what lets
  the Worker fire `repository_dispatch` for the transcode Action).
  Max lifetime 1 year — note the expiry, a dead token breaks transcoding.

And edit `wrangler.jsonc` **in the GitHub web editor** (no clone needed) to set:

- `d1_databases[0].database_id` → real ID from step 1
- `vars.GOOGLE_CLIENT_ID`, `vars.R2_ACCOUNT_ID`, `vars.GH_REPO`

(There is no `SITE_URL` var — the site derives its base URL from the request
origin, so it works on `*.workers.dev` and `16colors.com` automatically.)

Committing that edit to master triggers the deploy workflow.

## 6. First deploy + admin

Once secrets + `database_id` are in place, any push to master runs
`.github/workflows/deploy.yml`: `npm ci` → `astro build` → apply
`migrations/` → `wrangler deploy`.

After the client's first Google sign-in, promote them to admin via the D1
console (Dashboard → D1 → 16_colors → Console):

```sql
UPDATE users SET is_admin = 1 WHERE email = 'client@example.com';
```

## 7. Domain

Workers → sixteen-colors → Settings → Domains & Routes → Add → custom domain
`16colors.com` (Cloudflare will ask to move DNS into Cloudflare — or keep the
current registrar and add the record it gives you). Then turn GitHub Pages off
(repo Settings → Pages → None).

## Local dev (only if someone wants to hack on it)

```sh
cp .dev.vars.example .dev.vars   # fill in
npm run db:migrate:local         # one-time local schema
npm run dev                      # astro dev — real local D1/R2 via platform proxy
npm run preview                  # wrangler dev on the built worker
npm run deploy                   # manual deploy (needs wrangler login / API token)
```
