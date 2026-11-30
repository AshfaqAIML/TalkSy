/**
 * Vercel build-time database seeder.
 *
 * On read-only serverless hosts the seeded SQLite database cannot ship in
 * the repository (97 MB of binary data does not belong in git), so the
 * deployment pipeline builds it from the content-as-code at build time:
 *
 *   vercel.json buildCommand
 *     → mkdir -p db
 *     → DATABASE_URL=file:$PWD/db/custom.db prisma db push   (schema)
 *     → bun scripts/vercel-seed.ts                            (this file)
 *        ├─ bun scripts/sync-content.ts      (curriculum content mirror)
 *        ├─ bun scripts/seed-exams.ts        (specs, rubrics, pathways, mocks)
 *        └─ bun scripts/seed-programme.ts    (chapter programme + demo learner)
 *     → next build   (db/custom.db now exists and is traced into the
 *                     serverless functions via outputFileTracingIncludes)
 *
 * At runtime src/lib/db.ts stages the bundled database into /tmp per lambda
 * instance. Data written on Vercel is ephemeral (demo mode); for durable
 * learner records use a hosted database — see docs/DEPLOYMENT.md §7.
 *
 * Each seed step is a standalone bun process (they self-execute on import
 * and own their PrismaClient lifecycle), so failures abort the build loudly
 * instead of shipping a half-seeded database.
 */

import { spawnSync } from "node:child_process";

const STEPS: Array<{ cmd: string; args: string[]; label: string }> = [
  { cmd: "bun", args: ["scripts/sync-content.ts"], label: "curriculum content mirror" },
  { cmd: "bun", args: ["scripts/seed-exams.ts"], label: "exam specifications, rubrics, pathways, mocks" },
  { cmd: "bun", args: ["scripts/seed-programme.ts"], label: "chapter programme + demo learner" },
];

function main(): number {
  if (!process.env.DATABASE_URL) {
    console.error(
      "[vercel-seed] DATABASE_URL is not set — expected the build command to " +
        "export DATABASE_URL=file:$PWD/db/custom.db before running this script.",
    );
    return 1;
  }

  for (const step of STEPS) {
    console.log(`[vercel-seed] ${step.label}…`);
    const result = spawnSync(step.cmd, step.args, {
      stdio: "inherit",
      env: process.env,
    });
    if (result.error) {
      console.error(`[vercel-seed] could not start ${step.cmd}: ${result.error.message}`);
      return 1;
    }
    if (result.status !== 0) {
      console.error(`[vercel-seed] step failed (${step.cmd} ${step.args.join(" ")}, exit ${result.status}) — aborting build.`);
      return result.status ?? 1;
    }
  }

  console.log("[vercel-seed] database seeded: curriculum mirror, exam academy and demo learner are in place.");
  return 0;
}

process.exit(main());
