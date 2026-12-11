import { spawn } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { emitKeypressEvents, type Key } from "node:readline";
import type { BackonBackend } from "./backon-detect";
import type { Check } from "./doctor";

export type FrontonTab = "pages" | "components" | "doctor" | "tasks";

export interface ProjectTask {
  name: string;
  command: string;
}

export interface ProjectTaskResult {
  exitCode: number | null;
  signal: string | null;
  error?: Error;
}

export interface ProjectTaskProcess {
  done: Promise<ProjectTaskResult>;
  stop: () => Promise<void>;
}

export interface RouteEntrySummary {
  path: string;
  component: string;
  lazy: boolean;
}

export interface ComponentEntrySummary {
  group: string;
  name: string;
  relPath: string;
}

export interface FrontonSnapshot {
  root: string;
  projectName: string;
  routingEnabled: boolean;
  pages: RouteEntrySummary[];
  components: ComponentEntrySummary[];
  backend?: BackonBackend;
  hasVercelPlaceholder: boolean;
  checks: Check[];
  healthy: boolean;
  tasks: ProjectTask[];
}

export interface FrontonTuiState {
  tab: FrontonTab;
  selectedIndex: number;
  statusMessage?: string;
  runningTask?: string;
  taskOutput?: string[];
}

export interface FrontonTuiActions {
  loadSnapshot: () => Promise<FrontonSnapshot>;
  addPage: () => Promise<string | void>;
  addComponent: () => Promise<string | void>;
  syncApi: () => Promise<string | void>;
  setVercelBackendUrl: () => Promise<string | void>;
  startTask: (name: string, onOutput: (chunk: string) => void) => ProjectTaskProcess;
}

const ANSI_RESET = "\x1b[0m";
const ANSI_BOLD = "\x1b[1m";
const ANSI_DIM = "\x1b[2m";
const ANSI_CYAN = "\x1b[36m";
const ANSI_GREEN = "\x1b[32m";
const ANSI_YELLOW = "\x1b[33m";
const ANSI_INVERSE = "\x1b[7m";
const ANSI_REGEX = /\x1b\[[0-9;]*m/g;

function visibleLength(text: string): number {
  return text.replace(ANSI_REGEX, "").length;
}

function padOrTruncate(text: string, width: number): string {
  const len = visibleLength(text);
  if (len === width) return text;
  if (len < width) return text + " ".repeat(width - len);
  const plain = text.replace(ANSI_REGEX, "");
  return width <= 1 ? plain.slice(0, width) : plain.slice(0, width - 1) + "…";
}

/** Parses `src/routes.tsx` for route paths, components, and lazy-loading status. */
export function parseRoutesSummary(routesSource: string): RouteEntrySummary[] {
  const lazyComponents = new Set<string>();
  for (const match of routesSource.matchAll(/^const\s+(\w+)\s*=\s*lazy\(/gm)) {
    if (match[1]) lazyComponents.add(match[1]);
  }

  const routes: RouteEntrySummary[] = [];
  for (const match of routesSource.matchAll(/\{\s*path:\s*"([^"]+)"\s*,\s*element:\s*<(\w+)\s*\/>/g)) {
    const path = match[1]!;
    const component = match[2]!;
    routes.push({ path, component, lazy: lazyComponents.has(component) });
  }
  return routes;
}

/** Lists component files under `src/components/<group>/<Name>.tsx`. */
export async function listProjectComponents(cwd: string): Promise<ComponentEntrySummary[]> {
  const baseDir = join(cwd, "src", "components");
  const results: ComponentEntrySummary[] = [];
  try {
    const entries = await readdir(baseDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        const subFiles = await readdir(join(baseDir, entry.name), { withFileTypes: true });
        for (const f of subFiles) {
          if (f.isFile() && /\.(?:tsx|jsx)$/.test(f.name)) {
            results.push({
              group: entry.name,
              name: f.name.replace(/\.(?:tsx|jsx)$/, ""),
              relPath: `src/components/${entry.name}/${f.name}`,
            });
          }
        }
      } else if (entry.isFile() && /\.(?:tsx|jsx)$/.test(entry.name)) {
        results.push({
          group: "root",
          name: entry.name.replace(/\.(?:tsx|jsx)$/, ""),
          relPath: `src/components/${entry.name}`,
        });
      }
    }
  } catch {
    return [];
  }
  return results.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

export async function readProjectName(cwd: string): Promise<string> {
  try {
    const pkg = JSON.parse(await readFile(join(cwd, "package.json"), "utf-8")) as { name?: string };
    return pkg.name ?? "fronton-app";
  } catch {
    return "fronton-app";
  }
}

export async function listProjectTasks(cwd: string): Promise<ProjectTask[]> {
  const pkg: unknown = JSON.parse(await readFile(join(cwd, "package.json"), "utf-8"));
  if (typeof pkg !== "object" || pkg === null || !("scripts" in pkg) || typeof pkg.scripts !== "object" || pkg.scripts === null) {
    return [];
  }
  return Object.entries(pkg.scripts)
    .filter((entry): entry is [string, string] => typeof entry[1] === "string")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name]) => ({ name, command: `bun run ${name}` }));
}

export function startProjectTask(
  cwd: string,
  name: string,
  onOutput: (chunk: string) => void
): ProjectTaskProcess {
  const child = spawn("bun", ["run", name], {
    cwd,
    detached: process.platform !== "win32",
    stdio: ["ignore", "pipe", "pipe"],
  });
  let spawnError: Error | undefined;
  child.stdout.setEncoding("utf8").on("data", onOutput);
  child.stderr.setEncoding("utf8").on("data", onOutput);
  child.on("error", (error) => {
    spawnError = error;
  });

  const done = new Promise<ProjectTaskResult>((resolve) => {
    child.on("close", (exitCode, signal) => resolve({ exitCode, signal, error: spawnError }));
  });

  let stopPromise: Promise<void> | undefined;
  const stop = (): Promise<void> => {
    if (stopPromise) return stopPromise;
    stopPromise = (async () => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      try {
        if (child.pid && process.platform !== "win32") process.kill(-child.pid, "SIGINT");
        else child.kill("SIGINT");
      } catch {
        child.kill("SIGINT");
      }

      const timeout = setTimeout(() => {
        try {
          if (child.pid && process.platform !== "win32") process.kill(-child.pid, "SIGKILL");
          else child.kill("SIGKILL");
        } catch {
          child.kill("SIGKILL");
        }
      }, 3000);
      timeout.unref();
      await done;
      clearTimeout(timeout);
    })();
    return stopPromise;
  };

  return { done, stop };
}

export function itemCountForTab(snapshot: FrontonSnapshot, tab: FrontonTab): number {
  if (tab === "pages") return snapshot.pages.length;
  if (tab === "components") return snapshot.components.length;
  if (tab === "doctor") return snapshot.checks.length;
  return snapshot.tasks.length;
}

export function clampSelection(snapshot: FrontonSnapshot, state: FrontonTuiState): FrontonTuiState {
  const maxIndex = Math.max(0, itemCountForTab(snapshot, state.tab) - 1);
  const selectedIndex = Math.min(Math.max(0, state.selectedIndex), maxIndex);
  return selectedIndex === state.selectedIndex ? state : { ...state, selectedIndex };
}

const TABS: FrontonTab[] = ["pages", "components", "doctor", "tasks"];

export function nextTab(current: FrontonTab, delta: 1 | -1): FrontonTab {
  const idx = TABS.indexOf(current);
  return TABS[(idx + delta + TABS.length) % TABS.length]!;
}

/** Pure renderer for `create-fronton studio`. */
export function renderFrontonTuiFrame(snapshot: FrontonSnapshot, rawState: FrontonTuiState, width = 96, height = 26): string {
  const state = clampSelection(snapshot, rawState);
  const cols = Math.max(60, width);
  const rows = Math.max(16, height);
  const leftWidth = Math.max(26, Math.min(38, Math.floor(cols * 0.38)));
  const rightWidth = cols - leftWidth - 3;

  const tabPill = (tab: FrontonTab, label: string) =>
    state.tab === tab ? `${ANSI_INVERSE}${ANSI_BOLD} ${label} ${ANSI_RESET}` : `${ANSI_DIM} ${label} ${ANSI_RESET}`;

  const backendBadge = snapshot.backend ? `backon: ../${snapshot.backend.name}:${snapshot.backend.port}` : "no backend";
  const header = `${ANSI_BOLD}${ANSI_CYAN}fronton studio${ANSI_RESET}  ${ANSI_DIM}${snapshot.projectName} · ${backendBadge}${ANSI_RESET}`;
  const warnCount = snapshot.checks.filter((c) => c.status === "warn").length;
  const tabBar = [
    tabPill("pages", `1 Pages (${snapshot.pages.length})`),
    tabPill("components", `2 Components (${snapshot.components.length})`),
    tabPill("doctor", `3 Doctor (${warnCount} warn)`),
    tabPill("tasks", `4 Tasks (${snapshot.tasks.length})`),
  ].join("  ");
  const rule = `${ANSI_DIM}${"─".repeat(cols)}${ANSI_RESET}`;

  const leftLines: string[] = [];
  const rightLines: string[] = [];

  if (state.tab === "pages") {
    if (!snapshot.routingEnabled) {
      leftLines.push(`${ANSI_DIM}(routing disabled)${ANSI_RESET}`);
      rightLines.push(`${ANSI_BOLD}No src/routes.tsx found${ANSI_RESET}`, "", "This project was scaffolded without react-router.");
    } else if (snapshot.pages.length === 0) {
      leftLines.push(`${ANSI_DIM}(no routes parsed)${ANSI_RESET}`);
      rightLines.push("Press [a] to add a lazy-loaded page.");
    } else {
      snapshot.pages.forEach((pg, i) => {
        const selected = i === state.selectedIndex;
        const prefix = selected ? `${ANSI_CYAN}▸${ANSI_RESET} ` : "  ";
        const badge = pg.lazy ? "" : ` ${ANSI_YELLOW}[eager]${ANSI_RESET}`;
        leftLines.push(`${selected ? ANSI_BOLD : ""}${prefix}${pg.path} → ${pg.component}${badge}${ANSI_RESET}`);
      });
      const active = snapshot.pages[state.selectedIndex];
      if (active) {
        rightLines.push(
          `${ANSI_BOLD}Route: ${active.path}${ANSI_RESET}`,
          "",
          `Component: ${active.component}`,
          `File:      src/pages/${active.component}.tsx`,
          `Splitting: ${active.lazy ? `${ANSI_GREEN}lazy() chunk${ANSI_RESET}` : `${ANSI_YELLOW}eager (main bundle)${ANSI_RESET}`}`
        );
      }
    }
  } else if (state.tab === "components") {
    if (snapshot.components.length === 0) {
      leftLines.push(`${ANSI_DIM}(no components yet)${ANSI_RESET}`);
      rightLines.push("Press [a] to create a component under src/components/.");
    } else {
      snapshot.components.forEach((comp, i) => {
        const selected = i === state.selectedIndex;
        const prefix = selected ? `${ANSI_CYAN}▸${ANSI_RESET} ` : "  ";
        leftLines.push(`${selected ? ANSI_BOLD : ""}${prefix}${comp.group}/${comp.name}${ANSI_RESET}`);
      });
      const active = snapshot.components[state.selectedIndex];
      if (active) {
        rightLines.push(
          `${ANSI_BOLD}${active.name}${ANSI_RESET}`,
          "",
          `Group: ${active.group}`,
          `File:  ${active.relPath}`
        );
      }
    }
  } else if (state.tab === "doctor") {
    snapshot.checks.forEach((chk, i) => {
      const selected = i === state.selectedIndex;
      const prefix = selected ? `${ANSI_CYAN}▸${ANSI_RESET} ` : "  ";
      const icon =
        chk.status === "ok"
          ? `${ANSI_GREEN}✓${ANSI_RESET}`
          : chk.status === "warn"
            ? `${ANSI_YELLOW}!${ANSI_RESET}`
            : `${ANSI_DIM}i${ANSI_RESET}`;
      leftLines.push(`${prefix}${icon} ${chk.label}`);
    });
    const active = snapshot.checks[state.selectedIndex];
    if (active) {
      rightLines.push(
        `${ANSI_BOLD}${active.label} [${active.status}]${ANSI_RESET}`,
        "",
        active.detail,
        "",
        snapshot.backend
          ? `${ANSI_DIM}Press [s] to run sync-api${snapshot.hasVercelPlaceholder ? ", [v] to set Vercel backend URL" : ""}${ANSI_RESET}`
          : `${ANSI_DIM}No sibling backon backend detected.${ANSI_RESET}`
      );
    }
  } else {
    if (snapshot.tasks.length === 0) {
      leftLines.push(`${ANSI_DIM}(no package scripts)${ANSI_RESET}`);
      rightLines.push("No scripts are declared in package.json.");
    } else {
      snapshot.tasks.forEach((task, i) => {
        const selected = i === state.selectedIndex;
        const marker = state.runningTask === task.name ? `${ANSI_YELLOW}●${ANSI_RESET}` : " ";
        const prefix = selected ? `${ANSI_CYAN}▸${ANSI_RESET} ` : "  ";
        leftLines.push(`${selected ? ANSI_BOLD : ""}${prefix}${marker} ${task.name}${ANSI_RESET}`);
      });
      const active = snapshot.tasks[state.selectedIndex];
      if (active) {
        rightLines.push(
          `${ANSI_BOLD}${active.name}${ANSI_RESET}`,
          "",
          `Command: ${active.command}`,
          state.runningTask === active.name ? `${ANSI_YELLOW}Running…${ANSI_RESET}` : "Press [enter] to run.",
          "",
          ...(state.taskOutput ?? []).slice(-Math.max(1, bodyRowsFor(height) - 5))
        );
      }
    }
  }

  const bodyRows = bodyRowsFor(rows);
  const body: string[] = [];
  for (let r = 0; r < bodyRows; r++) {
    const l = padOrTruncate(leftLines[r] ?? "", leftWidth);
    const rt = padOrTruncate(rightLines[r] ?? "", rightWidth);
    body.push(`${l} ${ANSI_DIM}│${ANSI_RESET} ${rt}`);
  }

  const shortcuts =
    state.tab === "pages"
      ? "[a] Add page  [s] Sync API  [r] Refresh"
      : state.tab === "components"
        ? "[a] Add component  [s] Sync API  [r] Refresh"
        : state.tab === "doctor"
          ? "[s] Sync API  [v] Set Vercel backend URL  [r] Re-run doctor"
          : state.runningTask
            ? "[enter] Run selected task  [x] Stop task  [r] Refresh"
            : "[enter] Run selected task  [r] Refresh";
  const statusLine = state.statusMessage
    ? `${ANSI_CYAN}${state.statusMessage}${ANSI_RESET}`
    : `${ANSI_DIM}↑/↓ Move  Tab/1-4 Switch  q Quit${ANSI_RESET}`;

  return [padOrTruncate(header, cols), padOrTruncate(tabBar, cols), rule, ...body, rule, `${ANSI_DIM}${shortcuts}${ANSI_RESET}\n${statusLine}`].join("\n");
}

function bodyRowsFor(height: number): number {
  return Math.max(6, height - 6);
}

function enterAltScreen(): void {
  process.stdout.write("\x1b[?1049h\x1b[?25l");
}

function exitAltScreen(): void {
  process.stdout.write("\x1b[?25h\x1b[?1049l");
}

/** Interactive keyboard TUI for `create-fronton studio`. */
export async function runFrontonStudioTui(actions: FrontonTuiActions): Promise<void> {
  let snapshot = await actions.loadSnapshot();
  let state: FrontonTuiState = { tab: "pages", selectedIndex: 0 };
  let activeTask: ProjectTaskProcess | undefined;

  emitKeypressEvents(process.stdin);
  enterAltScreen();

  const draw = () => {
    const width = process.stdout.columns || 96;
    const height = process.stdout.rows || 26;
    process.stdout.write("\x1b[H\x1b[2J" + renderFrontonTuiFrame(snapshot, state, width, height));
  };

  const runInteractive = async (fn: () => Promise<string | void>) => {
    process.stdin.setRawMode(false);
    exitAltScreen();
    try {
      const msg = await fn();
      snapshot = await actions.loadSnapshot();
      state = clampSelection(snapshot, { ...state, statusMessage: msg || undefined });
    } catch (err) {
      state = { ...state, statusMessage: `Error: ${err instanceof Error ? err.message : String(err)}` };
    }
    enterAltScreen();
    process.stdin.setRawMode(true);
    process.stdin.resume();
    draw();
  };

  try {
    process.stdin.setRawMode(true);
    process.stdin.resume();
    draw();

    await new Promise<void>((resolve) => {
      const onResize = () => draw();
      const cleanup = () => {
        process.stdin.removeListener("keypress", onKeypress);
        process.stdout.removeListener("resize", onResize);
      };

      const onKeypress = async (str: string, key: Key) => {
        if ((key.ctrl && key.name === "c") || key.name === "escape" || str === "q") {
          cleanup();
          await activeTask?.stop();
          resolve();
          return;
        }

        if (str === "1") state = clampSelection(snapshot, { tab: "pages", selectedIndex: 0 });
        else if (str === "2") state = clampSelection(snapshot, { tab: "components", selectedIndex: 0 });
        else if (str === "3") state = clampSelection(snapshot, { tab: "doctor", selectedIndex: 0 });
        else if (str === "4") state = clampSelection(snapshot, { tab: "tasks", selectedIndex: 0 });
        else if (key.name === "tab" || key.name === "right") {
          state = clampSelection(snapshot, { tab: nextTab(state.tab, 1), selectedIndex: 0 });
        } else if (key.name === "left") {
          state = clampSelection(snapshot, { tab: nextTab(state.tab, -1), selectedIndex: 0 });
        } else if (key.name === "up" || str === "k") {
          state = clampSelection(snapshot, { ...state, selectedIndex: state.selectedIndex - 1 });
        } else if (key.name === "down" || str === "j") {
          state = clampSelection(snapshot, { ...state, selectedIndex: state.selectedIndex + 1 });
        } else if (str === "r") {
          snapshot = await actions.loadSnapshot();
          state = clampSelection(snapshot, { ...state, statusMessage: "Refreshed." });
        } else if (str === "s") {
          await runInteractive(() => actions.syncApi());
        } else if (str === "v" && state.tab === "doctor") {
          await runInteractive(() => actions.setVercelBackendUrl());
        } else if (str === "x" && activeTask) {
          state = { ...state, statusMessage: `Stopping ${state.runningTask ?? "task"}…` };
          await activeTask.stop();
        } else if (key.name === "return" && state.tab === "tasks" && !activeTask) {
          const task = snapshot.tasks[state.selectedIndex];
          if (task) {
            state = { ...state, runningTask: task.name, taskOutput: [], statusMessage: `Running ${task.command}…` };
            const process = actions.startTask(task.name, (chunk) => {
              const output = [...(state.taskOutput ?? []), ...chunk.replace(/\r/g, "\n").split("\n")];
              state = { ...state, taskOutput: output.slice(-80) };
              draw();
            });
            activeTask = process;
            void process.done.then((result) => {
              if (activeTask !== process) return;
              activeTask = undefined;
              const status = result.error
                ? `Task failed: ${result.error.message}`
                : result.exitCode === 0
                  ? `Finished ${task.command}.`
                  : `Task exited with ${result.exitCode ?? result.signal}.`;
              state = { ...state, runningTask: undefined, statusMessage: status };
              draw();
            });
          }
        } else if (str === "a") {
          if (state.tab === "pages") await runInteractive(() => actions.addPage());
          else if (state.tab === "components") await runInteractive(() => actions.addComponent());
        }

        draw();
      };

      process.stdin.on("keypress", onKeypress);
      process.stdout.on("resize", onResize);
    });
  } finally {
    await activeTask?.stop();
    if (process.stdin.isTTY) process.stdin.setRawMode(false);
    process.stdin.pause();
    exitAltScreen();
  }
}
