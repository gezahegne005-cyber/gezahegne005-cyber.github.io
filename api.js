import { BACKEND_URL, TOKEN_KEY } from "./config.js";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function setToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function formatDetail(detail) {
  if (!detail) return "Request failed.";
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail.map((d) => d?.msg || JSON.stringify(d)).join("; ");
  }
  return JSON.stringify(detail);
}

export function sanitizeErrorText(text, status = 0) {
  const cleaned = String(text || "").replace(/<[^>]+>/g, " ").trim();
  if (!cleaned) return status ? `HTTP ${status}` : "Network error.";
  return cleaned.slice(0, 300);
}

export async function parseJsonOrText(res) {
  const text = await res.text();
  try {
    return { data: JSON.parse(text), rawText: text };
  } catch {
    return { data: null, rawText: text };
  }
}

export async function apiFetch(path, options = {}) {
  const headers = new Headers(options.headers || {});
  const token = getToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${BACKEND_URL}${path}`, {
    ...options,
    headers,
  });

  const { data, rawText } = await parseJsonOrText(res);
  if (!res.ok) {
    const message = data?.detail
      ? formatDetail(data.detail)
      : sanitizeErrorText(rawText, res.status);
    const err = new Error(message);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data ?? rawText;
}

export const authApi = {
  login: (payload) => apiFetch("/auth/login", { method: "POST", body: JSON.stringify(payload) }),
  register: (payload) => apiFetch("/auth/register", { method: "POST", body: JSON.stringify(payload) }),
  me: () => apiFetch("/auth/me"),
  listUsers: () => apiFetch("/admin/users"),
  updateQuota: (userId, payload) =>
    apiFetch(`/admin/users/${encodeURIComponent(userId)}/quota`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
};
