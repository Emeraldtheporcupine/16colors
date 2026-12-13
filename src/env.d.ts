/// <reference path="../.astro/types.d.ts" />
/// <reference types="@cloudflare/workers-types" />

interface Env {
  DB: D1Database;
  BUCKET: R2Bucket;
  ASSETS: Fetcher;
  SITE_URL?: string;
  WORKER_ORIGIN?: string;
  GOOGLE_CLIENT_ID: string;
  GH_REPO: string;
  R2_ACCOUNT_ID: string;
  STRIPE_SECRET_KEY: string;
  STRIPE_WEBHOOK_SECRET: string;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
  JOB_CALLBACK_SECRET: string;
  GH_TOKEN: string;
  CHECKOUT_GATE: string;
}

type Runtime = import('@astrojs/cloudflare').Runtime<Env>;

declare namespace App {
  interface Locals extends Runtime {
    user?: import('./lib/types').User | null;
  }
}
