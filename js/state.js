import {
  SESSIONS_KEY,
  PERSONAL_KEY,
  WEB_SEARCH_KEY,
  ROLE_KEY,
  DEFAULT_VOICE_PREFS,
} from "./config.js";

export function deriveTitle(messages = []) {
  const firstUser = messages.find((m) => m.role === "user" && m.content?.trim());
  if (!firstUser) return "New chat";
  const text = firstUser.content.trim().replace(/\s+/g, " ");
  return text.length > 42 ? `${text.slice(0, 42)}…` : text;
}

export function createSession(title = "New chat") {
  return {
    id: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title,
    createdAt: new Date().toISOString(),
    messages: [],
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (Array.isArray(parsed?.sessions) && parsed.sessions.length) {
      return {
        sessions: parsed.sessions,
        activeId: parsed.activeId || parsed.sessions[0].id,
      };
    }
  } catch {
    // Fall back to a fresh session
  }
  const initial = createSession();
  return { sessions: [initial], activeId: initial.id };
}

export function saveState({ sessions, activeId }) {
  try {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify({ sessions, activeId }));
  } catch {
    // Ignore storage quota errors
  }
}

export function getPrefs() {
  return {
    personalMode: localStorage.getItem(PERSONAL_KEY) === "1",
    webSearch: localStorage.getItem(WEB_SEARCH_KEY) !== "0",
    role: localStorage.getItem(ROLE_KEY) || "assistant",
    voice: {
      ...DEFAULT_VOICE_PREFS,
      lang: localStorage.getItem("gezehegn_voice_lang") || DEFAULT_VOICE_PREFS.lang,
      rate: Number(localStorage.getItem("gezehegn_voice_rate")) || DEFAULT_VOICE_PREFS.rate,
    },
  };
}

export function downloadFile(filename, content, mimeType = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportSession(session, format = "md") {
  const safeTitle = (session?.title || "chat").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const messages = session?.messages || [];

  if (format === "json") {
    downloadFile(`${safeTitle}.json`, JSON.stringify(session, null, 2), "application/json");
    return;
  }
  if (format === "csv") {
    const rows = [
      ["role", "content"],
      ...messages.map((m) => [m.role, JSON.stringify(m.content || "")]),
    ];
    const csv = rows.map((r) => `${r[0]},${r[1]}`).join("\n");
    downloadFile(`${safeTitle}.csv`, csv, "text/csv;charset=utf-8");
    return;
  }
  const body = messages.map((m) => `### ${m.role.toUpperCase()}\n\n${m.content || ""}`).join("\n\n---\n\n");
  const ext = format === "txt" ? "txt" : "md";
  downloadFile(`${safeTitle}.${ext}`, `# ${session?.title || "Chat"}\n\n${body}`, "text/markdown;charset=utf-8");
}
