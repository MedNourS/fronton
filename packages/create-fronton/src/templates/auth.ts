export function renderAuthApiClient(): string {
  return `import { resolveApiBaseUrl } from "@mednours/fronton/client";

const BASE_URL = resolveApiBaseUrl() || (import.meta.env.DEV ? "/api" : "");

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(BASE_URL + path, {
    ...init,
    credentials: init?.credentials ?? "include",
  });
  if (!res.ok) {
    const body: unknown = await res.json().catch(() => undefined);
    const errorValue =
      typeof body === "object" && body !== null && "error" in body ? body.error : undefined;
    const message =
      typeof errorValue === "object" && errorValue !== null && "message" in errorValue &&
      typeof errorValue.message === "string"
        ? errorValue.message
        : "Request failed with status " + res.status;
    throw new Error(message);
  }
  const responseText = await res.text();
  return responseText ? (JSON.parse(responseText) as T) : (undefined as T);
}
`;
}

export function renderAuthProvider(): string {
  return `import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { apiRequest } from "./api";

export type AuthUser = Record<string, unknown>;

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  error: Error | null;
  login: (credentials: object) => Promise<void>;
  register: (credentials: object) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function isAuthUser(value: unknown): value is AuthUser {
  return typeof value === "object" && value !== null;
}

function readUser(value: unknown): AuthUser | null {
  if (!isAuthUser(value)) return null;
  const nested = "user" in value ? value.user : value;
  return isAuthUser(nested) ? nested : null;
}

function toError(value: unknown): Error {
  return value instanceof Error ? value : new Error(String(value));
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<unknown>("/auth/me", { credentials: "include" })
      .then((response) => {
        if (active) setUser(readUser(response));
      })
      .catch((reason: unknown) => {
        if (active) setError(toError(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function submit(path: string, credentials: object): Promise<void> {
    setError(null);
    try {
      const response = await apiRequest<unknown>(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(credentials),
        credentials: "include",
      });
      setUser(readUser(response));
    } catch (reason) {
      const requestError = toError(reason);
      setError(requestError);
      throw requestError;
    }
  }

  async function logout(): Promise<void> {
    setError(null);
    try {
      await apiRequest<unknown>("/auth/logout", { method: "POST", credentials: "include" });
      setUser(null);
    } catch (reason) {
      const requestError = toError(reason);
      setError(requestError);
      throw requestError;
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        error,
        login: (credentials) => submit("/auth/login", credentials),
        register: (credentials) => submit("/auth/register", credentials),
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside <AuthProvider>.");
  return context;
}
`;
}

export function renderProtectedRoute(): string {
  return `import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { useAuth } from "../../lib/auth";

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return null;
  return user ? <>{children}</> : <Navigate to="/login" state={{ from: location }} replace />;
}
`;
}

export function renderAuthSection(hasBackend: boolean, deployTarget: "vercel" | "hostinger" | "other"): string {
  return `
## Authentication

Opt-in cookie authentication is scaffolded in \`src/lib/auth.tsx\`. \`AuthProvider\` is mounted
inside \`BrowserRouter\`, and \`useAuth()\` exposes \`user\`, \`login\`, \`register\`, \`logout\`, and
\`loading\` (plus an \`error\` for failed requests). The starter expects JSON endpoints at
\`/auth/me\`, \`/auth/login\`, \`/auth/register\`, and \`/auth/logout\`; adjust those paths and response
shape to match your backend. Requests send cookies with \`credentials: "include"\`.

\`ProtectedRoute\` uses declarative \`react-router\` components and can wrap a route element in
\`src/routes.tsx\`, for example:

\`\`\`tsx
{ path: "/account", element: <ProtectedRoute><Account /></ProtectedRoute> }
\`\`\`

${hasBackend ? "The detected backend is proxied at `/api` during development." : "Add a backend and configure a dev proxy for `/api` before using the auth endpoints."} ${
    deployTarget === "vercel"
      ? "In production, set `VITE_API_BASE_URL=/api`; `vercel.json` rewrites `/api/*` to the configured backend. Replace its reserved `https://your-backend.example.com` destination."
      : "In production, set `VITE_API_BASE_URL=/api` and configure your host to reverse-proxy `/api/*` to the backend on the same origin."
  }
`;
}
