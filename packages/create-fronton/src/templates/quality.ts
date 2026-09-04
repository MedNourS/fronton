/**
 * The two pieces that keep a generated project from failing silently: an
 * error boundary, and a linter.
 */

/**
 * A class error boundary, because React still offers no hook equivalent —
 * getDerivedStateFromError/componentDidCatch only exist on classes.
 *
 * The case it exists for is specific and routine rather than exotic. Every
 * route in a fronton project is lazy-loaded, so navigating runs a dynamic
 * import; deploy a new build while someone has the tab open and their
 * cached index.html points at chunk filenames that no longer exist. The
 * import rejects, the rejection throws during render, and with nothing to
 * catch it React unmounts the whole tree — a completely blank page, with
 * only "Failed to fetch dynamically imported module" in a console nobody
 * has open. Verified by serving a real build and 404ing one chunk: blank
 * body, one console error, no other symptom.
 *
 * Reloading fixes it (a fresh index.html names the new chunks), which is
 * why that case gets its own message and a button. It deliberately does
 * NOT reload on its own: if the chunk is missing for any other reason —
 * a bad deploy, an offline device, a CDN serving stale HTML — an automatic
 * reload is an infinite refresh loop the user can't escape.
 */
export function renderErrorBoundary(): string {
  return `import { Component, type ErrorInfo, type ReactNode } from "react";

/**
 * A lazily-imported route chunk that no longer exists — almost always
 * because a new version was deployed while this tab was open. Matched on
 * message text because that's all these arrive as; the wording differs
 * per browser, hence the alternatives.
 */
function isStaleChunkError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /dynamically imported module|Importing a module script failed|Loading chunk \\\\d+ failed/i.test(message);
}

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Replace with your error reporter when you have one. Keep the
    // component stack: it's the only part that says *where* this happened,
    // and it isn't in the error itself.
    console.error(error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    const stale = isStaleChunkError(error);

    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6">
        <h1 className="text-2xl font-bold text-slate-900">
          {stale ? "This page needs a refresh" : "Something went wrong"}
        </h1>
        <p className="text-slate-600">
          {stale
            ? "A new version was deployed while this tab was open, so part of the app is no longer available. Reloading picks up the current one."
            : error.message}
        </p>
        <button
          type="button"
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700"
          onClick={() => window.location.reload()}
        >
          Reload
        </button>
      </div>
    );
  }
}
`;
}

/**
 * oxlint rather than ESLint, and the reason is worth writing down because
 * it will change: linting TypeScript with ESLint needs typescript-eslint
 * for the parser, and typescript-eslint's current release still declares
 * `typescript: >=4.8.4 <6.1.0` while this scaffold generates TypeScript 7.
 * That combination isn't supported today. oxlint parses TypeScript itself,
 * so it doesn't care which tsc version the project is on, and it's fast
 * enough to run on every save.
 *
 * The two hooks rules are the point of having a linter here at all.
 * exhaustive-deps catches the stale-closure bug that produces a component
 * reading a value from three renders ago; rules-of-hooks catches a hook
 * behind a condition, which corrupts hook order for every later render.
 * Both are errors, not warnings — neither has a legitimate "I meant that"
 * case. Verified against a file breaking both.
 *
 * They matter more with React Compiler enabled: the compiler silently
 * skips components whose code it can't prove safe, so without a linter
 * saying which ones, you can turn it on and get nothing while believing
 * otherwise.
 */
export function renderOxlintConfig(): string {
  return `{
  "$schema": "https://raw.githubusercontent.com/oxc-project/oxc/main/npm/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "categories": {
    "correctness": "warn"
  },
  "rules": {
    "react-hooks/rules-of-hooks": "error",
    "react-hooks/exhaustive-deps": "error"
  },
  "ignorePatterns": ["dist", "dev-dist", "src-tauri", "android"]
}
`;
}
