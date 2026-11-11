# Cloudflare Workers deployment

R1 University deploys to Cloudflare Workers through the OpenNext Cloudflare
adapter. The adapter builds the Next.js app into a Worker bundle, and the
wrapper in `scripts/r1-cloudflare.mjs` owns the build, secret sanitization, and
deployment steps.

Do **not** run `wrangler deploy` directly against this repository. Wrangler can
auto-detect Next.js and choose its own migration path; that path bypasses the
environment sanitizer and the pinned-version checks in the wrapper.

## Pinned versions

| Component | Version | Why |
| --- | --- | --- |
| `next` | `16.4.2` | Supported Next.js release that passes the adapter's support check. |
| `@opennextjs/cloudflare` | `1.20.12` | Current adapter release tested with Next.js 16.4.2. |
| `wrangler` | `4.151.3` | Tested Wrangler release for the OpenNext adapter. |
| Node.js | 20.9 or newer | Required by Next.js 16 and Wrangler. |

The wrapper refuses to build or deploy if these versions drift. Updating any of
them requires re-running the full local verification described below.

## Prerequisites

- Node.js 20.9+ and npm.
- A Cloudflare account with access to the `r1-school` Worker.
- Cloudflare credentials for deployment, either:
  - `npx wrangler login`, or
  - a `CLOUDFLARE_API_TOKEN` environment variable with Workers Scripts/Assets
    permissions.
- The runtime secrets listed below for a functional deployment.

## Local verification (no upload)

```bash
npm ci
npm run typecheck
npm run lint
npx vitest run
npm test
npm run build
npm run build:cloudflare
npm run preview:cloudflare -- --port 8788
npm run deploy:cloudflare:dry-run
```

`npm run preview:cloudflare` serves the built Worker on
`http://localhost:8788` and never touches production resources. Stop it with
Ctrl+C.

`npm run deploy:cloudflare:dry-run` performs the full Next.js/OpenNext build,
bundles the Worker with Wrangler, and validates the bundle locally. It uploads
nothing. Use this before every real deployment.

### Local runtime secrets

Server-only values are **not** embedded in the build. For local preview, copy
`.dev.vars.example` to `.dev.vars` and fill in local values:

```bash
cp .dev.vars.example .dev.vars
```

`.dev.vars` is gitignored. Never commit it and never reuse production secrets
in a file that leaves your machine.

## Build-time public variables

`NEXT_PUBLIC_*` values are inlined by Next.js at build time. Set the real
production values in `.env.local` (or the build environment) before running
`npm run build:cloudflare`:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_APP_URL` (the production URL used for auth redirects)
- Optional `NEXT_PUBLIC_FIREBASE_*` values if Firebase client features are used

The wrapper keeps only these `NEXT_PUBLIC_*` entries in the Worker environment
bundle. They are public by design and are already present in the browser
bundle.

## Runtime secrets

Set server-only values as Worker secrets, not as build-time variables:

```bash
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY --config wrangler.jsonc
npx wrangler secret put GEMINI_API_KEY --config wrangler.jsonc
npx wrangler secret put PRESENTATION_SHARE_SECRET --config wrangler.jsonc
```

The AI layer accepts either `GEMINI_API_KEY` or `GOOGLE_API_KEY`.

`PRESENTATION_SHARE_SECRET` keys the public presentation share tokens (the
HMAC lookup key and the AES-256-GCM envelope key). It is optional - without
it the token key falls back to `SUPABASE_SERVICE_ROLE_KEY` - but when it IS
set it must stay **stable for the lifetime of the deployment**: changing it
invalidates every live share link, because the lookup key is derived from the
same secret. See `docs/PUBLIC_PRESENTATION_SHARING.md`.

Optional non-secret runtime variables (`GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`,
`R1_WORK_PROJECT_QUOTA_BYTES`, `R1_AGENT_TIMEOUT_MS`,
`DISABLE_DISTRIBUTED_RATE_LIMIT`, `R1TUBE_PAYMENT_PROVIDER`, `PHET_CHECKOUT`)
can be added in the Cloudflare dashboard or as Wrangler variables. They are not
required for the default deployment.

Never place `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`,
`PRESENTATION_SHARE_SECRET`, or any other server-only value in a
`NEXT_PUBLIC_*` variable.

## Deploying

Always use the wrapper:

```bash
npm run deploy:cloudflare
```

The command:

1. Verifies Node.js, Next.js `16.4.2`, adapter `1.20.12`, Wrangler `4.151.3`,
   and the expected `wrangler.jsonc` bindings.
2. Builds Next.js into `.next` and runs the OpenNext adapter.
3. Removes every non-`NEXT_PUBLIC_*` value from
   `.open-next/cloudflare/next-env.mjs`.
4. Removes copied `.env*` files from `.open-next`.
5. Scans `.open-next` for the removed values and fails if any remain.
6. Runs the adapter's deployment command, which invokes Wrangler with
   `OPEN_NEXT_DEPLOY=true` so Wrangler does not auto-migrate the project.

The Worker name is `r1-school`, and the assets binding is `ASSETS`.
`wrangler.jsonc` does not define a custom domain or route, so the first deploy
targets the account's `workers.dev` hostname. Add a custom domain separately in
the Cloudflare dashboard if needed.

### CI / Cloudflare Workers Builds

If the repository is connected to Workers Builds, configure it to use the
wrapper rather than Wrangler's framework auto-detection:

- Build command: `npm run build:cloudflare`
- Deploy command: `npx opennextjs-cloudflare deploy --config wrangler.jsonc`

The build step must run the sanitizer before the deploy step. A deploy command
that calls `wrangler deploy` directly is not supported.

## What the wrapper protects against

OpenNext reads `.env*` files during the adapter build and writes the values into
`.open-next/cloudflare/next-env.mjs`. That file is part of the Worker bundle, so
server-only secrets would otherwise be uploaded with the Worker.

`scripts/r1-cloudflare.mjs` sanitizes that file, deletes copied env files, and
runs a value-based scan of both `.open-next` and `.wrangler/dry-run`. The scan
fails the command if a removed secret value is still present. Do not weaken or
skip this check to make a deployment pass; remove the value from the build
inputs instead.

## Known limitations

- **Supported lane, not a permanent pin.** Next.js 14 and 15 are both outside
  their support windows, and adapter `1.20.12` rejects them at build time.
  This deployment uses Next.js 16, whose support window runs through
  2027-10-21 under the adapter's policy. Plan and test the next upgrade before
  that date rather than pinning this combination indefinitely.
- **No persistent ISR cache.** `open-next.config.ts` uses the default dummy
  incremental cache, tag cache, and revalidation queue. The app has no ISR
  pages today. If ISR, on-demand revalidation, or `unstable_cache` is added,
  provision R2 and switch `incrementalCache` to the R2 override before relying
  on it.
- **Static asset headers.** Next.js `headers()` entries (CSP, HSTS, and related
  security headers) are applied by the Worker to dynamic responses. Files served
  directly from Workers Assets bypass the Next.js runtime. If those assets need
  their own headers, add a reviewed `public/_headers` file.
- **Image optimization.** Without a Cloudflare Images (`IMAGES`) binding, the
  adapter returns original images instead of resizing or converting them. The
  app still works, but `next/image` optimization is not active on Workers.
- **Windows is not fully supported by OpenNext.** The build and local preview
  were verified on Windows with Node.js 24.18, but OpenNext still prints a
  Windows-compatibility warning. CI on Linux is recommended for repeatable
  deployments.
- **No Cloudflare resources are created by this setup.** There are no R2, D1,
  Queues, or Images bindings. A deployment creates or updates the `r1-school`
  Worker and its static assets only.
- **Node-only modules.** `node:crypto` and similar APIs are supported through
  the `nodejs_compat` compatibility flag. Keep that flag enabled in
  `wrangler.jsonc`.

## Troubleshooting

- **`EPERM` during `npm ci` or a build:** stop any running `next dev`,
  `next start`, or `server.mjs` process that holds `.next` or `node_modules`.
- **`.next-build.lock` contention:** `scripts/r1-build.mjs` refuses concurrent
  production builds by design. Wait for the running build to finish. Only remove
  the lock if you have confirmed no build is running.
- **Transient Windows file lock during OpenNext bundling:** if esbuild reports
  `Cannot read directory` or `The process cannot access the file`, stop any
  preview or build process, remove only the generated `.open-next` directory,
  and retry. Do not delete source files or `node_modules` to work around it.
- **"Dynamic server usage" messages during build:** expected for API routes
  that read cookies or request data during static generation. They are not
  build failures.
- **Missing secrets in preview:** create `.dev.vars` from
  `.dev.vars.example`. The wrapper logs a reminder when the file is absent.
- **Secret scan failure:** the build inputs still contain a server-only value.
  Remove it from `.env*`, the shell environment, or the adapter config. Do not
  bypass the scan.
- **`workerd`, `sharp`, or `esbuild` install warnings:** npm may report skipped
  install scripts. Verify Wrangler and the adapter still run with
  `npx wrangler --version` and `npm run build:cloudflare`.

## Upgrading the deployment lane

1. Choose a Next.js version supported by the current adapter peer range and
   support policy. The adapter fails the build when the Next.js support window
   has ended; do not bypass that check.
2. Upgrade `next`, React/React DOM, `@opennextjs/cloudflare`, `wrangler`,
   ESLint, and `eslint-config-next` together, and update the exact pins in
   `package.json`.
3. Update the expected versions in `scripts/r1-cloudflare.mjs`.
4. Re-run `npm ci`, the full test suite, `npm run build:cloudflare`,
   `npm run preview:cloudflare`, and `npm run deploy:cloudflare:dry-run`.
5. Review `open-next.config.ts` for cache/binding changes and update
   `wrangler.jsonc` before deploying.

`scripts/r1-build.mjs` passes `--webpack` to `next build` because R1's build
integrity guard verifies the Webpack runtime output. Do not switch to
Turbopack without updating and re-testing that guard. The ESLint 9 flat config
in `eslint.config.mjs` keeps the React Compiler migration rules as warnings;
resolve them incrementally rather than disabling security or correctness rules.

Do not deploy until the dry run passes and the worker bundle has been checked
for embedded server-only values.
