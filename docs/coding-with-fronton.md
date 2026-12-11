# Coding with fronton

What a `create-fronton` project actually gives you, and how each piece is meant to be used. The
companion to [coding-with-backon](https://github.com/mednours/backon/blob/main/docs/coding-with-backon.md);
where the two meet — the dev proxy and the typed API client — is covered under
[Talking to backon](#talking-to-backon).

Everything here describes what the generator writes. None of it is locked: it's your code the
moment it lands, and the point of documenting the shape is that you can decide to leave it.

## The project

```
my-app/
  index.html            SEO + Open Graph tags, prefilled
  vite.config.ts        the plugin stack — this file IS the config
  vercel.json           deploy settings (or public/.htaccess for Apache hosts)
  .oxlintrc.json        lint rules
  .env.example
  src/
    main.tsx            mounts the router inside the error boundary
    routes.tsx          the route table
    pages/              one file per route
    components/
      shared/           used by more than one page
      <page>/           used by exactly one
    lib/
      api.ts            synced from backon — do not edit
    index.css
```

`pages/` and `routes.tsx` exist when routing or auth is enabled. `lib/api.ts` is created by the auth
option or by running `sync-api`.

## Commands

| Command | What it does |
| --- | --- |
| `bun run dev` | Vite dev server, with the backend proxy if one was detected |
| `bun run build` | Production build: obfuscation, compression, service worker |
| `bun run lint` | oxlint, including both React hooks rules |
| `bun run typecheck` | `tsc --noEmit` |
| `bun run add-page <slug>` | New page + route entry |
| `bun run add-component <group>/<name>` | New component |
| `bun run sync-api` | Pull the backend's typed client into `src/lib/api.ts` |
| `bun run doctor` | Check the seams — proxy port, stale client, lost lazy imports |

## Pages and routing

Routes live in one file, `src/routes.tsx`:

```tsx
const Home = lazy(() => import("./pages/Home"));
const About = lazy(() => import("./pages/About"));
// fronton:pages — `bun run add-page` inserts lazy imports above this line
const NotFound = lazy(() => import("./pages/NotFound"));

export const routes: RouteObject[] = [
  { path: "/", element: <Home /> },
  { path: "/about", element: <About /> },
  // fronton:routes — `bun run add-page` inserts route entries above this line
  { path: "*", element: <NotFound /> },
];
```

Two things about that file are load-bearing.

**The marker comments** are where `add-page` inserts. Delete them and the command stops working —
`bun run doctor` checks they're still there. Editing everything around them is fine.

**The catch-all stays last.** `path: "*"` matches anything, so a route added below it is
unreachable. Insertions go above the marker for that reason.

### Adding a page

```
bun run add-page about        # src/pages/About.tsx      at /about
bun run add-page blog/post    # src/pages/BlogPost.tsx   at /blog/post
bun run add-page users/:id    # src/pages/UsersId.tsx    at /users/:id
```

The component name is the slug in PascalCase with `:` stripped; the route path keeps the params.
The page gets a default export, which is what `React.lazy` requires.

Read a param with `useParams`:

```tsx
import { useParams } from "react-router";

export default function UsersId() {
  const { id } = useParams();
  return <div>{id}</div>;
}
```

### Why everything is lazy

Each page is `lazy(() => import(...))`, so it builds into its own chunk and a first visit downloads
only the route it landed on. Four pages, four chunks — and the main bundle doesn't grow when you
add a fifth.

This is the single easiest optimization to lose. Swap one entry for a plain
`import Home from "./pages/Home"` and that page silently moves into the main bundle. Nothing breaks,
so nothing tells you — except `bun run doctor`, which looks for exactly that.

### Why an explicit table instead of file-based routing

File-based routing (`vite-plugin-pages`, generouted) turns a file in `pages/` into a route with no
table at all. It's less to maintain and a reasonable choice for a long-lived project. It's not the
default here because it means another build plugin, routing rules encoded in filenames, and no
single place that answers "what routes exist". The table answers that in ten lines, and `add-page`
removes its only real cost.

Its genuine advantage — a lazy chunk per page — isn't given up, since every generated route is
already lazy.

## Components

```
src/components/
  shared/NavBar.tsx     used across pages
  home/Hero.tsx         only on /
  about/Faq.tsx         only on /about
```

```
bun run add-component hero          # -> shared/Hero.tsx
bun run add-component home/hero     # -> home/Hero.tsx
```

Grouping by page is what makes this worth a directory level: a component's location tells you where
it's used, so deleting a page tells you which components go with it. A flat `components/` stops
answering that around the tenth file.

A group matching no page warns rather than failing — `hom/hero` is usually a typo, but grouping by
feature instead of route is a legitimate choice.

Generated components look like this:

```tsx
export interface HeroProps {
  children?: ReactNode;
  /** Merged last, so a caller can override anything set here. */
  className?: string;
}

export function Hero({ children, className }: HeroProps) {
  return <div className={clsx("", className)}>{children}</div>;
}
```

Named export, not default: pages need a default for `lazy()`, components don't, and a named export
is what lets an editor rename propagate instead of leaving stale import names. The props interface
is exported because the usual reason to reach for a component's type is to build on it.

### On memo, useCallback and useMemo

Generated components have none, deliberately.

With React Compiler enabled, memoization is its job and hand-written memo is redundant. Without it,
the reflex is still usually wrong: `memo` on a component taking a callback or object prop
re-renders anyway, because a fresh reference fails the shallow compare. Reach for these when a
profile says to.

## Cookie authentication

`--auth` enables routing and generates `src/lib/auth.tsx` plus
`src/components/shared/ProtectedRoute.tsx`. `AuthProvider` is mounted inside `BrowserRouter`;
`useAuth()` exposes `user`, `login`, `register`, `logout`, and `loading` (and an `error` field).
Wrap route elements declaratively:

```tsx
{ path: "/account", element: <ProtectedRoute><Account /></ProtectedRoute> }
```

The starter calls `/auth/me`, `/auth/login`, `/auth/register`, and `/auth/logout`; change those paths
to match your backend. Requests include cookies. The generated API helper is local until `sync-api`
runs, after which the synced client exports the same request helper.

With a detected backend, `/api` is proxied during development. For Vercel production, replace the
backend URL placeholder in `vercel.json` and set `VITE_API_BASE_URL=/api`. Other hosts need their own
same-origin `/api/*` reverse proxy and the same environment variable.

## Talking to backon

### The dev proxy

If a sibling `backend/`, `server/` or `api/` folder depending on `@mednours/backon` existed at
scaffold time, `vite.config.ts` got this:

```ts
server: { proxy: backonProxy("http://localhost:3000") }
```

During `bun run dev`, a request to `/api/users` is forwarded to the backend as `/users` — the `/api`
prefix belongs to the proxy and is stripped before forwarding, because backon mounts routes at their
real paths. No CORS, no port in your fetch calls.

WebSocket upgrades on the same prefix are forwarded too, so a backon `defineWebSocket()` route works
through the dev server without extra setup.

The port comes from the backend's `.env` / `.env.example`. Change it there and `vite.config.ts` is
left behind — every request 502s with nothing explaining why. `bun run doctor` compares the two.

### The typed client

```
bun run sync-api
```

Re-runs `generate-client` in the backend, then copies the result to `src/lib/api.ts`:

```tsx
import { usersApi } from "../lib/api";

const users = await usersApi.listUsers<User[]>();
const one = await usersApi.getUser<User>(id);
```

Re-run it whenever the backend's routes change. `bun run doctor` flags a client missing a route the
backend now mounts.

**`src/lib/api.ts` is committed, not gitignored** — unlike backon's copy. A deploy builds this
project alone, with no backend checkout beside it to regenerate from.

Three things are rewritten on the way across, because backon generates that file for Node:

- `process.env.API_BASE_URL` becomes `resolveApiBaseUrl()`. In a browser bundle `process` doesn't
  exist, and backon's guarded version doesn't throw — it falls through to `""`, so a split-origin
  deploy quietly calls its own origin.
- The base URL gains the `/api` prefix in dev, since the generated paths are the backend's real ones
  and the proxy owns that prefix. Without it the request misses the proxy, Vite answers with
  `index.html`, and the call dies on `Unexpected token '<', "<!doctype "...`.
- An unused `import type { z } from "zod"` is dropped, since it would otherwise fail `typecheck` on
  a frontend with no reason to install zod.

The result:

```ts
const BASE_URL = resolveApiBaseUrl() || (import.meta.env.DEV ? "/api" : "");
```

`VITE_API_BASE_URL` set wins (frontend and backend on different origins). Otherwise dev goes through
the proxy, and production is same-origin.

### Request bodies

A generated method only takes a `body` argument when the backend's controller exports a
`<methodName>BodySchema` — which `bun run add-method` writes for you over in backon. Hand-write a
controller instead and the client silently omits the body parameter, so a POST sends nothing. If a
mutation isn't taking data, that's the reason.

## The error boundary

`src/components/shared/ErrorBoundary.tsx` wraps the app in `main.tsx`, outside `Suspense`.

It's there for one routine case. Every route is lazily imported, so navigating runs a dynamic
import. Deploy a new build while a tab is open and that tab's cached `index.html` still names chunk
files that no longer exist. The import rejects, the rejection throws during render, and without a
boundary React unmounts everything: a blank white page, with only
`Failed to fetch dynamically imported module` in a console nobody has open.

The boundary recognises that specific failure and says a new version was deployed, with a Reload
button — reloading fetches a fresh `index.html` naming the current chunks. It deliberately does not
reload on its own; if the chunk is missing for any other reason that's an unbreakable refresh loop.

Any other render error shows its message and the same button. Swap the `console.error` in
`componentDidCatch` for a real reporter when you have one, and keep the component stack — it's the
only part that says where the error happened.

## The build

`bun run build` runs four things in order, and the order matters.

**Tailwind class obfuscation** rewrites every utility class to a short hash (`bg-red-500` →
`f3a91c2`) in both the stylesheet and the built JS. Build only — `bun run dev` stays readable. It
works on finished output rather than source, so it survives minification renaming `clsx` to `u`.
What it can't reach: a class list built at runtime from an array with no literal strings, or a
template literal with real interpolation. Turn it off with `obfuscateTailwind({ enabled: false })`,
or exempt individual classes with `safelist` — worth doing for anything an end-to-end test selects
on.

**Gzip + Brotli** compress everything over 1 KiB, after obfuscation so the compressed files match
what ships.

**The service worker** (if you enabled PWA) precaches the built shell last, so it precaches the
final filenames.

## Linting

`bun run lint` runs oxlint with both React hooks rules as errors: `exhaustive-deps` (the stale
closure that makes a component read a value from three renders ago) and `rules-of-hooks` (a hook
behind a condition, which corrupts hook order for every render after it).

oxlint rather than ESLint for a specific, temporary reason: linting TypeScript through ESLint needs
`typescript-eslint` for the parser, and its current release declares `typescript: >=4.8.4 <6.1.0`
while this scaffold generates TypeScript 7. oxlint parses TypeScript itself, so the tsc version
doesn't matter. Revisit when typescript-eslint catches up.

## React Compiler

Opt-in at scaffold time; `vite.config.ts` gets `react({ compiler: true })` and `oxc-transform-react`
is installed. It auto-memoizes, which is why generated components carry no memo.

It isn't free: it emits a small runtime chunk and grows each compiled component — a 450-byte
component became 977 bytes in a real build. What it buys is fewer re-renders, not a smaller bundle.
`@vitejs/plugin-react` still labels native compiler support experimental.

The hooks lint rules matter more with it on: the compiler silently skips components whose code it
can't prove safe, so without the linter you can enable it and get nothing while believing otherwise.

## Deploying

`vercel.json` pins `bun install` / `bun run build` so Vercel doesn't guess a package manager, and
with routing it adds an SPA fallback rewrite — without which a refresh or a shared link on `/about`
404s. (Vercel applies rewrites after the filesystem check, so it can't shadow the hashed assets.)

For Apache-style hosts, `public/.htaccess` does the same job and Vite copies it into `dist/`
untouched.

`VITE_API_BASE_URL` only needs setting when the frontend and backend deploy to different origins.
Only `VITE_`-prefixed variables reach the browser — Vite drops the rest on purpose, so a backend
secret in the same `.env` never lands in the bundle.
