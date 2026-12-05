/// <reference types="vite/client" />

// Browser-safe runtime entry point (`@mednours/fronton/client`).
// Kept strictly free of Node built-ins and optional peer dependencies.

/**
 * Reads `import.meta.env.VITE_API_BASE_URL` at runtime in a Vite browser
 * bundle, returning `""` when unset (for same-origin deploys or Vite dev proxy).
 */
export function resolveApiBaseUrl(): string {
  const value = import.meta.env?.VITE_API_BASE_URL;
  return typeof value === "string" && value.length > 0 ? value : "";
}

/** Structured error thrown by `createApiClient()` on non-2xx responses, matching backon's error JSON shape. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export type ApiCredentials = NonNullable<RequestInit["credentials"]>;
export type ApiBodyInit = NonNullable<RequestInit["body"]>;

export interface ApiClientOptions {
  /** Override base URL (defaults to `resolveApiBaseUrl() || (DEV ? "/api" : "")`). */
  baseUrl?: string;
  /** Default fetch credentials mode (defaults to `"same-origin"`). */
  credentials?: ApiCredentials;
  /** Default headers merged into every request. */
  headers?: Record<string, string>;
  /** Optional custom fetch implementation (useful for tests or SSR). */
  fetch?: typeof fetch;
}

export interface ApiRequestOptions extends Omit<RequestInit, "body"> {
  /** Plain object/array is JSON-stringified automatically; BodyInit values pass through unchanged. */
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
}

function isBodyInit(value: unknown): value is ApiBodyInit {
  return (
    typeof value === "string" ||
    value instanceof FormData ||
    value instanceof URLSearchParams ||
    value instanceof Blob ||
    value instanceof ArrayBuffer ||
    ArrayBuffer.isView(value) ||
    (typeof ReadableStream !== "undefined" && value instanceof ReadableStream)
  );
}

function defaultClientBaseUrl(): string {
  const configured = resolveApiBaseUrl();
  if (configured) return configured;
  return import.meta.env?.DEV ? "/api" : "";
}

function buildUrl(baseUrl: string, path: string, query?: ApiRequestOptions["query"]): string {
  const normalizedBase = baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  let url = `${normalizedBase}${normalizedPath}`;
  if (query) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined) params.set(k, String(v));
    }
    const qs = params.toString();
    if (qs) url += `${url.includes("?") ? "&" : "?"}${qs}`;
  }
  return url;
}

/**
 * Lightweight typed fetch wrapper pre-wired for backon backends:
 * resolves `VITE_API_BASE_URL` / dev `/api` proxy, serializes JSON bodies,
 * and unwraps backon `{ error: { code, message, details } }` payloads into `ApiError`.
 */
export function createApiClient(options: ApiClientOptions = {}) {
  const baseUrl = options.baseUrl ?? defaultClientBaseUrl();
  const fetchFn = options.fetch ?? fetch;

  async function request<T = unknown>(path: string, init: ApiRequestOptions = {}): Promise<T> {
    const { body, query, headers, ...rest } = init;
    const mergedHeaders = new Headers(options.headers);
    if (headers) {
      new Headers(headers).forEach((value, key) => mergedHeaders.set(key, value));
    }

    let preparedBody: ApiBodyInit | undefined;
    if (body !== undefined) {
      if (isBodyInit(body)) {
        preparedBody = body;
      } else {
        preparedBody = JSON.stringify(body);
        if (!mergedHeaders.has("Content-Type")) {
          mergedHeaders.set("Content-Type", "application/json");
        }
      }
    }

    const res = await fetchFn(buildUrl(baseUrl, path, query), {
      credentials: options.credentials ?? "same-origin",
      ...rest,
      headers: mergedHeaders,
      body: preparedBody,
    });

    if (!res.ok) {
      let code = "http_error";
      let message = res.statusText || `Request failed with status ${res.status}`;
      let details: unknown;
      const contentType = res.headers.get("content-type") ?? "";
      if (contentType.includes("application/json")) {
        const parsed = (await res.json().catch(() => undefined)) as
          | { error?: { code?: string; message?: string; details?: unknown }; message?: string }
          | undefined;
        if (parsed?.error) {
          code = parsed.error.code ?? code;
          message = parsed.error.message ?? message;
          details = parsed.error.details;
        } else if (parsed?.message) {
          message = parsed.message;
        }
      }
      throw new ApiError(res.status, code, message, details);
    }

    if (res.status === 204 || res.headers.get("content-length") === "0") {
      return undefined as T;
    }

    const contentType = res.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      return (await res.json()) as T;
    }
    return (await res.text()) as unknown as T;
  }

  return {
    request,
    get: <T = unknown>(path: string, init?: Omit<ApiRequestOptions, "method" | "body">) =>
      request<T>(path, { ...init, method: "GET" }),
    post: <T = unknown>(path: string, body?: unknown, init?: Omit<ApiRequestOptions, "method" | "body">) =>
      request<T>(path, { ...init, method: "POST", body }),
    put: <T = unknown>(path: string, body?: unknown, init?: Omit<ApiRequestOptions, "method" | "body">) =>
      request<T>(path, { ...init, method: "PUT", body }),
    patch: <T = unknown>(path: string, body?: unknown, init?: Omit<ApiRequestOptions, "method" | "body">) =>
      request<T>(path, { ...init, method: "PATCH", body }),
    delete: <T = unknown>(path: string, init?: Omit<ApiRequestOptions, "method">) =>
      request<T>(path, { ...init, method: "DELETE" }),
  };
}

const preloadedLoaders = new WeakSet<() => Promise<unknown>>();

/**
 * Triggers a lazy route/component dynamic import once and caches the trigger
 * so repeated hover/focus events are free. Ideal for declarative React Router links.
 */
export function preloadChunk(loader: () => Promise<unknown>): void {
  if (preloadedLoaders.has(loader)) return;
  preloadedLoaders.add(loader);
  void loader().catch(() => {
    // Allow a retry if the network failed while preloading.
    preloadedLoaders.delete(loader);
  });
}

/** Returns React event handlers (`onMouseEnter`, `onFocus`, `onTouchStart`) that preload a lazy chunk on intent. */
export function createPrefetchHandlers(loader: () => Promise<unknown>) {
  const trigger = () => preloadChunk(loader);
  return {
    onMouseEnter: trigger,
    onFocus: trigger,
    onTouchStart: trigger,
  };
}
