# Vercel login-500 fix — deploy kit

Fixes `https://talksy-peach.vercel.app/#/login` returning
"Request failed (500)".

## Root cause

`db/custom.db` (the seeded SQLite database) is excluded from the GitHub
repository (`.gitignore` blocks `/db/`), so it never reached the Vercel
deployment. At runtime `src/lib/db.ts` had no bundled seed database to stage
into `/tmp`, Prisma opened a nonexistent file on the read-only filesystem,
and every database route — login, register, all authenticated APIs —
crashed with an empty-body 500.

## The fix

Build the database at deploy time from the content-as-code that IS in the
repo, instead of shipping a 97 MB binary in git.

This kit adds exactly:

```
vercel.json                  buildCommand: schema push -> seed -> next build
scripts/vercel-seed.ts       orchestrator (checked child processes)
scripts/sync-content.ts      curriculum content mirror seeder
scripts/seed-exams.ts        exam specs / rubrics / pathways / mocks
scripts/seed-programme.ts    chapter programme + demo learner seeder
scripts/seed.ts              demo-learner seeder (kept for `bun run db:seed`)
```

One-line `.gitignore` change: delete the `/scripts/` line (the deploy
pipeline needs those files in the repo). `/db/` stays ignored — the
database is now a build artifact, by design.

## How to apply (choose one)

### Option A — let the assistant push it

1. Open https://github.com/settings/installations (Settings → Applications).
2. Find the GitHub App used by this chat, click **Configure**,
   and under **Repository access** add `AshfaqAIML/TalkSy`.
3. Say "push the Vercel fix now" — the assistant pushes one commit; Vercel
   auto-redeploys.

### Option B — apply it yourself

```bash
cd TalkSy                        # your clone of AshfaqAIML/TalkSy
# copy the two folders from this kit over the repo root:
cp <kit>/vercel.json .
mkdir -p scripts && cp <kit>/scripts/* scripts/
# edit .gitignore: remove the "/scripts/" line
git add vercel.json scripts .gitignore
git commit -m "Vercel: build the SQLite DB at deploy time (fixes login 500)"
git push
```

Vercel rebuilds automatically (no settings change needed — `vercel.json`
now drives the build). First build takes ~4-8 minutes because it seeds the
full content: 3 exam specs, 4 rubrics, 45 mocks, 488 exam questions,
3 pathways, 6 courses / 266 lessons / 1237 programme questions, plus the
demo learner. The resulting database is ~28 MB and is traced into the
serverless functions.

## What was verified locally (before this kit was built)

Exact pipeline simulated on the current HEAD:

1. Fresh DB -> `prisma db push` -> `bun scripts/vercel-seed.ts`
2. `next build` -> `db/custom.db` (28 MB) present in `.next/standalone/db/`
3. Standalone server booted with `VERCEL=1` and NO `DATABASE_URL`:
   - the `/tmp` staging logic in `src/lib/db.ts` copied the bundled DB
   - login via API returned 200; the browser "Try the demo account" button
     reached `#/dashboard`
   - register created a user
   - `/api/exams/overview` and `/api/curriculum` returned real seeded data

## Runtime behavior (unchanged design)

- Each lambda instance stages its own copy in `/tmp`; writes are ephemeral
  (demo mode). For durable learner records use a hosted database
  (docs/DEPLOYMENT.md §7).
- `db/media` audio files remain out of git (binary); audio playback on the
  Vercel demo will 404 until the media folder is added separately.

## Security note

A GitHub token was pasted into the chat while reporting this bug. It is
exposed and should be revoked immediately at
https://github.com/settings/tokens.
