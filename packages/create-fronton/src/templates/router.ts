import type { BackonBackend } from "../backon-detect";

/**
 * Routing, opt-in at scaffold time: react-router with an explicit route
 * table in src/routes.tsx and page components in src/pages/.
 *
 * The alternative considered was file-based routing (vite-plugin-pages,
 * generouted), where a file in src/pages/ becomes a route with no table at
 * all. That's the better answer for a long-lived project — nothing to keep
 * in sync, and no generator to maintain. It's the worse answer here for
 * three reasons: it's another build plugin that can misbehave, routing
 * moves into filename conventions you have to remember, and there's no one
 * place that answers "what routes exist". The explicit table keeps that
 * answer in a file you can read, and `add-page` removes the only real cost
 * of it (remembering to add the entry).
 *
 * The one genuine advantage file-based routing has — a lazy dynamic import
 * per page, so a first visit only downloads the route it landed on — isn't
 * actually exclusive to it, and this template doesn't give it up:
 * everything below is generated with React.lazy(), and `add-page` writes
 * new entries the same way. That's the part people forget to do by hand.
 */

const MARKERS = {
  imports: "// fronton:pages — `bun run add-page` inserts lazy imports above this line",
  routes: "// fronton:routes — `bun run add-page` inserts route entries above this line",
};

export const PAGE_IMPORT_MARKER = MARKERS.imports;
export const ROUTE_ENTRY_MARKER = MARKERS.routes;

/**
 * The route table. Edited by add-page through the two marker comments
 * rather than by parsing the file: create-fronton generates this file and
 * owns its shape, so a marker is enough, and it avoids taking on a
 * TypeScript AST dependency (which is what backon needs, since it edits
 * route files whose shape the user has been changing freely).
 *
 * The catch-all sits last and stays last — inserting above the marker keeps
 * new routes ahead of it, which is the whole reason the marker is where it
 * is rather than at the end of the array.
 */
export function renderRoutesTsx(): string {
  return `import { lazy } from "react";
import type { RouteObject } from "react-router";

// Every page is lazy-loaded, so a first visit downloads only the route it
// landed on instead of the whole app. Worth keeping that way as you add
// pages — it's the single biggest thing you can do for load time here, and
// \`bun run add-page\` writes new entries in this same form.
const Home = lazy(() => import("./pages/Home"));
${MARKERS.imports}
const NotFound = lazy(() => import("./pages/NotFound"));

export const routes: RouteObject[] = [
  { path: "/", element: <Home /> },
  ${MARKERS.routes}
  { path: "*", element: <NotFound /> },
];
`;
}

export function renderMainTsxWithRouter(auth = false): string {
  return `import { StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, useRoutes } from "react-router";
import { ErrorBoundary } from "./components/shared/ErrorBoundary";
${auth ? 'import { AuthProvider } from "./lib/auth";\n' : ""}\
import { routes } from "./routes";
import "./index.css";

function App() {
  return useRoutes(routes);
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
${auth ? "      <AuthProvider>\n" : ""}\
      {/* ErrorBoundary sits outside Suspense so it catches a route chunk
          that fails to load, not just an error thrown once one renders.
          That case is routine: deploying replaces the hashed chunk files,
          and an already-open tab still asks for the old names. */}
      <ErrorBoundary>
        {/* Every route is lazy, so this boundary is required, not
            optional — without it React throws the moment a route resolves.
            null rather than a spinner on purpose: chunks this small resolve
            fast enough that a flashed spinner reads as jank. Put a real
            skeleton here once a route loads something slow. */}
        <Suspense fallback={null}>
          <App />
        </Suspense>
      </ErrorBoundary>
${auth ? "      </AuthProvider>\n" : ""}\
    </BrowserRouter>
  </StrictMode>
);
`;
}

export function renderNotFoundPage(): string {
  return `import { Link } from "react-router";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-bold text-slate-900">404</h1>
      <p className="text-slate-600">That page doesn't exist.</p>
      <Link className="text-sm font-semibold text-slate-900 underline" to="/">
        Back home
      </Link>
    </div>
  );
}
`;
}

/** PascalCase component name for a route slug: "about" -> "About", "users/:id" -> "UsersId". */
export function componentNameFor(slug: string): string {
  const name = slug
    .split("/")
    .flatMap((segment) => segment.replace(/^:/, "").split(/[-_]/))
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join("");
  return name || "Page";
}

/** Route path for a slug: "about" -> "/about", "users/:id" -> "/users/:id". */
export function routePathFor(slug: string): string {
  return "/" + slug.replace(/^\/+/, "").replace(/\/+$/, "");
}

export function renderPage(componentName: string, routePath: string): string {
  return `export default function ${componentName}() {
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-bold text-slate-900">${componentName}</h1>
      <p className="text-slate-600">
        Generated by <code className="rounded bg-slate-100 px-1 py-0.5 text-sm">add-page</code> for
        <code className="rounded bg-slate-100 px-1 py-0.5 text-sm">${routePath}</code>.
      </p>
    </div>
  );
}
`;
}

export interface RouteInsertion {
  code: string;
  /** Set when the route or component was already there — nothing was changed. */
  conflict?: string;
}

/**
 * Inserts a page's lazy import and route entry at the two markers. Pure and
 * string-based so it's directly testable, and so a caller can see a
 * conflict before anything is written to disk.
 */
export function insertRoute(routesSource: string, componentName: string, routePath: string): RouteInsertion {
  if (!routesSource.includes(MARKERS.imports) || !routesSource.includes(MARKERS.routes)) {
    return {
      code: routesSource,
      conflict:
        "src/routes.tsx is missing the `fronton:pages` / `fronton:routes` marker comments that say where to insert. Add the route by hand, or restore the markers.",
    };
  }
  if (new RegExp(`\\bconst ${componentName}\\b`).test(routesSource)) {
    return { code: routesSource, conflict: `${componentName} is already imported in src/routes.tsx.` };
  }
  if (new RegExp(`path:\\s*"${routePath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`).test(routesSource)) {
    return { code: routesSource, conflict: `${routePath} is already routed in src/routes.tsx.` };
  }

  const code = routesSource
    .replace(MARKERS.imports, `const ${componentName} = lazy(() => import("./pages/${componentName}"));\n${MARKERS.imports}`)
    .replace(MARKERS.routes, `{ path: "${routePath}", element: <${componentName} /> },\n  ${MARKERS.routes}`);

  return { code };
}

/** Documentation for the generated README, rendered only when routing is on. */
export function renderRoutingSection(backend: BackonBackend | undefined): string {
  return `
## Routing

react-router, with the route table in \`src/routes.tsx\` and page components in \`src/pages/\`. To add
one:

\`\`\`
bun run add-page about          # -> src/pages/About.tsx at /about
bun run add-page users/:id      # -> src/pages/UsersId.tsx at /users/:id
\`\`\`

That writes the component and inserts its lazy import and route entry into \`src/routes.tsx\` at the
\`fronton:pages\` / \`fronton:routes\` markers, above the catch-all. Adding one by hand is fine too —
copy the shape of an existing entry, and keep the \`lazy()\` wrapper.

Every page is lazy-loaded, so a first visit downloads only the route it landed on rather than the
whole app. That's worth preserving as the app grows; it's the biggest single lever on load time
here, and the easiest to lose by adding a plain import.${
    backend
      ? `

Pages can call the backend through \`src/lib/api.ts\` once you've run \`bun run sync-api\` — see the
Backend section above.`
      : ""
  }
`;
}

/**
 * A component, at src/components/<group>/<Name>.tsx.
 *
 * The group is the page the component belongs to, or "shared" for anything
 * used by more than one — so a component's location says where it's used,
 * and deleting a page tells you exactly which components can go with it.
 * That's the whole reason the directory level exists; a flat
 * src/components/ stops answering that question about ten components in.
 *
 * Named export rather than default: components aren't lazy-loaded the way
 * pages are (so nothing needs a default), and a named export is what makes
 * a rename propagate through editor tooling instead of quietly leaving
 * stale import names behind.
 *
 * The props interface is exported too, since the usual reason to reach for
 * a component's type is to build on it — a wrapper's own props, or a
 * Pick<> of them.
 *
 * Deliberately no React.memo, no useCallback, no useMemo. On React 19 those
 * are either the compiler's job (see the `compiler` scaffold option) or, in
 * the common case, cost more than they save: memo on a component taking an
 * object or a callback prop re-renders anyway, since a fresh reference
 * fails the shallow compare. Reach for them when a profile says to, not by
 * reflex on a component that renders a div.
 */
export function renderComponent(componentName: string, group: string): string {
  return `import clsx from "clsx";
import type { ReactNode } from "react";

export interface ${componentName}Props {
  children?: ReactNode;
  /** Merged last, so a caller can override anything set here. */
  className?: string;
}

export function ${componentName}({ children, className }: ${componentName}Props) {
  return <div className={clsx("", className)}>{children}</div>;
}
`;
}

/** Page component names a generated routes.tsx lazily imports, lowercased — the valid non-"shared" groups. */
export function pageGroupsFrom(routesSource: string): string[] {
  return Array.from(routesSource.matchAll(/import\("\.\/pages\/(\w+)"\)/g)).map((m) =>
    (m[1] as string).toLowerCase()
  );
}
