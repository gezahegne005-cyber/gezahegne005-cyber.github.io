import { API_BASE, BACKEND_URL } from "./config.js";

const KEYS = {
  token: "gezahegn_ai_token",
  user: "gezahegn_ai_user",
  sessionsPrefix: "gezahegn_ai_sessions_v1_",
  activeIdPrefix: "gezahegn_ai_active_session_",
  voicePrefs: "gezahegn_ai_voice_prefs",
  notes: "gezahegn_ai_notes_v1",
};

const BASE_URL = (
  (typeof API_BASE === "string" && API_BASE.trim()) ||
  (typeof BACKEND_URL === "string" && BACKEND_URL.trim()) ||
  "https://gezahegn-ai-backend.onrender.com"
).replace(/\/+$/, "");

const LARGE_UPLOAD_THRESHOLD = 2 * 1024 * 1024; // 2 MB -> multipart /upload
const MAX_FILES_PER_CHAT = 50;
const MAX_HISTORY_TURNS = 6;
const MAX_DOC_CHARS = 6000;
const STREAM_RENDER_INTERVAL_MS = 45;
const SCROLL_LOCK_THRESHOLD_PX = 120;
const RETRYABLE_STATUSES = new Set([408, 429, 500, 502, 503, 504]);
const $ = (id) => document.getElementById(id);

const SLASH_COMMANDS = [
  { cmd: "/fast", desc: "Switch to Fast model (gemini-3.5-flash-lite)" },
  { cmd: "/balanced", desc: "Switch to Balanced model (gemini-helium)" },
  { cmd: "/deep", desc: "Switch to Deep model (gemini-4-neon)" },
  { cmd: "/redo", desc: "Regenerate the last assistant reply" },
  { cmd: "/sources", desc: "Open the Sources panel" },
  { cmd: "/export-md", desc: "Export current chat as Markdown" },
  { cmd: "/new", desc: "Start a new chat session" },
  { cmd: "/clear", desc: "Clear messages in the current chat" },
];

const MODEL_ALLOWLIST = new Set([
  "gemini-3.5-flash-lite",
  "gemini-helium",
  "gemini-3.8-flash",
  "gemini-4-hydrogen",
  "gemini-4-neon",
  "gemini-4-carbon",
]);

const MODEL_FALLBACKS = [
  "gemini-3.5-flash-lite",
  "gemini-helium",
  "gemini-3.8-flash",
  "gemini-4-hydrogen",
  "gemini-4-neon",
  "gemini-4-carbon",
];

const DEPTH_CONFIG = {
  fast: {
    model: "gemini-3.5-flash-lite",
    max_output_tokens: 1024,
    skill_instruction: "Be concise, fast, and direct.",
  },
  balanced: {
    model: "gemini-helium",
    max_output_tokens: 2048,
    skill_instruction: "",
  },
  deep: {
    model: "gemini-4-neon",
    max_output_tokens: 4096,
    skill_instruction:
      "Provide a thorough, rigorous analysis: state assumptions, check edge cases, verify math/logic, and include actionable code or steps.",
  },
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const readJson = (key, fallback) => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "null");
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
};

const writeJson = (key, val) => {
  try {
    localStorage.setItem(key, JSON.stringify(val));
    return true;
  } catch {
    return false;
  }
};

const getClientTimeMeta = () => {
  const now = new Date();
  return {
    client_time: now.toISOString(),
    client_local_time: now.toLocaleString(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  };
};

const formatError = (err) => {
  if (!err) return "Unknown error";
  if (typeof err === "string") return err;
  if (err instanceof Error && err.message && err.message !== "[object Object]") return err.message;
  const c = err.detail ?? err.error ?? err.message ?? err;
  if (typeof c === "string" && c !== "[object Object]") return c;
  if (Array.isArray(c)) {
    return c
      .map((i) =>
        typeof i === "string"
          ? i
          : `${i?.loc?.join(".") ? i.loc.join(".") + ": " : ""}${i?.msg || i?.message || formatError(i)}`
      )
      .join("; ");
  }
  try {
    const s = JSON.stringify(c);
    return s && s !== "{}" ? s : "Request failed";
  } catch {
    return "Request failed";
  }
};

const escapeHtml = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const normalizeMarkdown = (text) =>
  String(text || "")
    .replace(/\r\n/g, "\n")
    .replace(/\s+---\s+/g, "\n\n---\n\n")
    .replace(/\s+(#{1,6}\s+)/g, "\n\n$1")
    .replace(/\s+(\*\s+)/g, "\n$1");

const dom = {
  authGate: $("authGate"),
  authForm: $("authForm"),
  authTabLogin: $("tabLogin") || $("authTabLogin"),
  authTabRegister: $("tabRegister") || $("authTabRegister"),
  authEmail: $("authEmail"),
  authPassword: $("authPassword"),
  authSubmitBtn: $("authSubmitBtn"),
  authError: $("authError"),
  serverStatus: $("backendHint") || $("serverStatus"),
  appShell: $("appShell"),
  userChip: $("userBadge") || $("userChip"),
  toggleSourcesBtn: $("toggleSourcesBtn"),
  sourcesPanel: $("sourcesPanel"),
  closeSourcesBtn: $("closeSourcesBtn"),
  sourcesPanelBody: $("sourcesPanelBody"),
  adminBtn: $("adminToggleBtn") || $("adminBtn"),
  adminPanel: $("adminPanel"),
  refreshUsersBtn: $("refreshUsersBtn"),
  adminUsersBody: $("adminUsersBody"),
  signOutBtn: $("logoutBtn") || $("signOutBtn"),
  drawer: $("sidebar") || $("drawer"),
  backdrop: $("drawerBackdrop") || $("backdrop"),
  menuBtn: $("toggleSidebarBtn") || $("menuBtn"),
  closeDrawerBtn: $("closeDrawerBtn"),
  newChatBtn: $("newChatBtn"),
  sessionSearch: $("historySearch") || $("sessionSearch"),
  chatSearch: $("searchBox"),
  sessionList: $("sessionList"),
  clearBtn: $("clearBtn"),
  expPdf: $("expPdf"),
  expTxt: $("expTxt"),
  exportMdBtn: $("exportMdBtn"),
  exportJsonBtn: $("exportJsonBtn"),
  expCsv: $("expCsv"),
  chatScroll: $("chatScroll"),
  welcome: $("welcome"),
  modeChatBtn: $("modeChatBtn"),
  modeTaskBtn: $("modeTaskBtn"),
  status: $("status"),
  statusActionBtn: $("statusActionBtn"),
  promptInput: $("promptInput"),
  sendBtn: $("sendBtn"),
  micBtn: $("micBtn"),
  aiMode: $("aiMode"),
  modelSelect: $("modelSelect"),
  attachBtn: $("attachBtn") || $("plusBtn") || $("uploadBtn"),
  fileInput: $("fileInput"),
  chips: $("activeChips") || $("chips"),
  composerCard: document.querySelector(".composer-card") || document.querySelector(".composer-wrap"),
  toolsBtn: $("toolsBtn"),
  toolsMenu: $("toolsMenu"),
  menuUploadBtn: $("menuUploadBtn"),
  menuSourceBtn: $("menuSourceBtn"),
  webSearchToggle: $("webSearchToggle"),
  personalToggle: $("personalToggle"),
  liveToggleBtn: $("liveToggleBtn"),
  stopVoiceBtn: $("stopVoiceBtn"),
  voiceStatus: $("liveStatus") || $("voiceStatus"),
  voiceMenuBtn: $("voiceMenuBtn"),
  voicePopover: $("voicePopover"),
  autoSpeakToggle: $("autoSpeakToggle"),
  voiceLangSelect: $("voiceLangSelect"),
  voiceRateInput: $("voiceRateInput"),
  slashMenu: $("slashMenu"),
  scrollBottomBtn: $("scrollBottomBtn"),
};

const getUserKeySuffix = (user = state?.user) => {
  const email = String(user?.email || "").trim().toLowerCase();
  return email || "guest";
};

const getUserSessionsKey = (user) => `${KEYS.sessionsPrefix}${getUserKeySuffix(user)}`;
const getUserActiveKey = (user) => `${KEYS.activeIdPrefix}${getUserKeySuffix(user)}`;

const initialUser = readJson(KEYS.user, null);
const initialToken = localStorage.getItem(KEYS.token) || "";
const initialSessions = initialToken ? readJson(getUserSessionsKey(initialUser), []) : [];

const state = {
  mode: "login",
  uiMode: "chat",
  depth: "fast",
  selectedModel: "",
  token: initialToken,
  user: initialUser,
  sessions: Array.isArray(initialSessions) ? initialSessions : [],
  activeSessionId: initialToken ? localStorage.getItem(getUserActiveKey(initialUser)) || "" : "",
  readingFiles: false,
  busy: false,
  streamController: null,
  eventsBound: false,
  voicePrefs: { autoSpeak: true, lang: "en-US", rate: 1.0, ...(readJson(KEYS.voicePrefs, {}) || {}) },
  recognition: null,
  liveActive: false,
  autoScrollLocked: true,
  slashIndex: 0,
  slashFiltered: [],
};

const voiceRuntime = {
  speaking: false,
  pausedBySpeech: false,
  desiredLive: false,
  lastSpokenAt: 0,
};

const resolveModelForRequest = () => {
  if (state.selectedModel && MODEL_ALLOWLIST.has(state.selectedModel)) {
    return state.selectedModel;
  }
  const cfg = DEPTH_CONFIG[state.depth] || DEPTH_CONFIG.fast;
  return MODEL_ALLOWLIST.has(cfg.model) ? cfg.model : "gemini-3.5-flash-lite";
};

const getModelCandidates = (primaryModel) => {
  const list = [primaryModel, ...MODEL_FALLBACKS].filter((m) => MODEL_ALLOWLIST.has(m));
  return [...new Set(list)];
};

const isNearBottom = () => {
  const el = dom.chatScroll;
  if (!el) return true;
  return el.scrollHeight - el.scrollTop - el.clientHeight < SCROLL_LOCK_THRESHOLD_PX;
};

const syncScrollBottomBtn = () => {
  if (!dom.scrollBottomBtn || !dom.chatScroll) return;
  const hasMessages = (getActiveSession().messages || []).length > 0;
  const show = hasMessages && !isNearBottom();
  dom.scrollBottomBtn.classList.toggle("hidden", !show);
};

const ensureUxOverlays = () => {
  if (!dom.slashMenu && dom.composerCard) {
    const menu = document.createElement("div");
    menu.id = "slashMenu";
    menu.className = "slash-menu hidden";
    menu.setAttribute("role", "listbox");
    menu.style.cssText =
      "position:absolute;left:12px;right:12px;bottom:calc(100% + 8px);z-index:40;background:#0f172a;color:#f8fafc;border:1px solid rgba(148,163,184,0.28);border-radius:14px;padding:6px;box-shadow:0 12px 30px rgba(0,0,0,0.28);max-height:260px;overflow:auto;";
    if (getComputedStyle(dom.composerCard).position === "static") {
      dom.composerCard.style.position = "relative";
    }
    dom.composerCard.appendChild(menu);
    dom.slashMenu = menu;
  }

  if (!dom.scrollBottomBtn && dom.chatScroll?.parentElement) {
    const btn = document.createElement("button");
    btn.id = "scrollBottomBtn";
    btn.type = "button";
    btn.className = "pill-btn scroll-bottom-btn hidden";
    btn.textContent = "↓ Scroll to bottom";
    btn.style.cssText =
      "position:sticky;bottom:12px;margin-left:auto;z-index:20;box-shadow:0 6px 18px rgba(0,0,0,0.2);";
    btn.onclick = () => {
      state.autoScrollLocked = true;
      dom.chatScroll.scrollTop = dom.chatScroll.scrollHeight;
      syncScrollBottomBtn();
    };
    dom.chatScroll.appendChild(btn);
    dom.scrollBottomBtn = btn;
  }
};

const hideSlashMenu = () => {
  dom.slashMenu?.classList.add("hidden");
  state.slashFiltered = [];
  state.slashIndex = 0;
};

const renderSlashMenu = () => {
  if (!dom.slashMenu || !dom.promptInput) return;
  const val = dom.promptInput.value || "";
  if (!val.startsWith("/") || /\s/.test(val)) {
    hideSlashMenu();
    return;
  }
  const query = val.toLowerCase();
  const matches = SLASH_COMMANDS.filter((item) => item.cmd.startsWith(query));
  if (!matches.length) {
    hideSlashMenu();
    return;
  }
  state.slashFiltered = matches;
  state.slashIndex = Math.min(state.slashIndex, matches.length - 1);

  dom.slashMenu.innerHTML = "";
  matches.forEach((item, idx) => {
    const row = document.createElement("button");
    row.type = "button";
    row.className = `slash-item${idx === state.slashIndex ? " active" : ""}`;
    row.style.cssText = `display:flex;justify-content:space-between;align-items:center;width:100%;text-align:left;padding:8px 10px;border:0;border-radius:10px;background:${
      idx === state.slashIndex ? "rgba(59,130,246,0.22)" : "transparent"
    };color:inherit;cursor:pointer;font-size:13px;`;
    row.innerHTML = `<strong>${escapeHtml(item.cmd)}</strong><span style="opacity:0.75;font-size:12px;">${escapeHtml(item.desc)}</span>`;
    row.onclick = () => {
      dom.promptInput.value = item.cmd;
      hideSlashMenu();
      handleSlashCommand(item.cmd, getActiveSession());
    };
    dom.slashMenu.appendChild(row);
  });
  dom.slashMenu.classList.remove("hidden");
};

const autoResizePrompt = () => {
  if (!dom.promptInput) return;
  dom.promptInput.style.height = "auto";
  dom.promptInput.style.height = `${Math.min(dom.promptInput.scrollHeight, 220)}px`;
};

const setStatus = (m) => {
  if (dom.status) dom.status.textContent = m || "Ready.";
};
const setAuthError = (m) => {
  if (dom.authError) dom.authError.textContent = m || "";
};
const setServerStatus = (m) => {
  if (dom.serverStatus) dom.serverStatus.textContent = m || "";
};

const syncSendButton = () => {
  if (!dom.sendBtn) return;
  if (state.busy && state.streamController) {
    dom.sendBtn.disabled = false;
    dom.sendBtn.textContent = "Stop";
    dom.sendBtn.title = "Stop generating";
  } else {
    dom.sendBtn.disabled = state.busy;
    dom.sendBtn.textContent = "Send";
    dom.sendBtn.title = "Send message";
  }
};

const saveSessions = () => {
  if (!state.token) return;
  const slimSessions = state.sessions.map((s) => ({
    ...s,
    documentContext: typeof s.documentContext === "string" ? s.documentContext.slice(-MAX_DOC_CHARS) : "",
    files: Array.isArray(s.files)
      ? s.files.map(({ file_id, name, mime_type, size }) => ({
          ...(file_id ? { file_id } : {}),
          name,
          mime_type,
          size,
        }))
      : [],
  }));
  if (!writeJson(getUserSessionsKey(state.user), slimSessions)) {
    setStatus("Storage full; recent changes may not persist.");
  }
  try {
    localStorage.setItem(getUserActiveKey(state.user), state.activeSessionId || "");
  } catch {}
};

const saveVoicePrefs = (patch) => {
  state.voicePrefs = { ...state.voicePrefs, ...patch };
  writeJson(KEYS.voicePrefs, state.voicePrefs);
};

const hideOpenPanels = () => {
  dom.drawer?.classList.remove("open");
  dom.backdrop?.classList.add("hidden");
  dom.toolsMenu?.classList.add("hidden");
  dom.voicePopover?.classList.add("hidden");
  dom.adminPanel?.classList.add("hidden");
  dom.sourcesPanel?.classList.remove("open");
  dom.sourcesPanel?.classList.add("hidden");
  hideSlashMenu();
  document.querySelectorAll(".msg-more-menu").forEach((el) => el.classList.add("hidden"));
};

const getActiveSession = () => {
  let s = state.sessions.find((x) => x.id === state.activeSessionId) || state.sessions[0];
  if (!s) {
    s = {
      id: `s_${Date.now()}`,
      title: "New chat",
      updatedAt: new Date().toISOString(),
      messages: [],
      files: [],
      sources: [],
      documentContext: "",
    };
    state.sessions.unshift(s);
  }
  if (!Array.isArray(s.files)) s.files = [];
  if (!Array.isArray(s.messages)) s.messages = [];
  if (!Array.isArray(s.sources)) s.sources = [];
  if (typeof s.documentContext !== "string") s.documentContext = "";
  state.activeSessionId = s.id;
  return s;
};

const buildHistoryPayload = (session, limit = MAX_HISTORY_TURNS) =>
  (session.messages || [])
    .filter((m) => m && typeof m.content === "string" && m.content.trim() && m.content !== "Thinking...")
    .slice(-limit)
    .map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: m.content.slice(0, 3000),
    }));

const buildSessionPayloadFiles = (session) => {
  const fileIds = [];
  const attachments = [];
  for (const f of session.files || []) {
    if (f.file_id) fileIds.push(f.file_id);
    else if (f.data_base64) {
      attachments.push({
        name: f.name,
        mime_type: f.mime_type,
        size: f.size,
        data_base64: f.data_base64,
      });
    }
  }
  return { fileIds, attachments };
};

/* === Sources Panel & Cards === */
function setSourcesPanelOpen(open) {
  if (!dom.sourcesPanel) return;
  const isOpen = Boolean(open);
  dom.sourcesPanel.classList.toggle("hidden", !isOpen);
  dom.sourcesPanel.classList.toggle("open", isOpen);
  if (dom.toggleSourcesBtn) {
    dom.toggleSourcesBtn.setAttribute("aria-expanded", String(isOpen));
  }
}

function normalizeSourceItems(sourcesDetail = [], fallbackUrls = []) {
  if (Array.isArray(sourcesDetail) && sourcesDetail.length > 0) {
    return sourcesDetail.filter(Boolean);
  }
  return (Array.isArray(fallbackUrls) ? fallbackUrls : [])
    .map((u) => String(u || "").trim())
    .filter(Boolean)
    .map((url) => {
      let domain = "provided";
      try {
        const parsed = new URL(url);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
          domain = parsed.hostname;
        }
      } catch {}
      return { title: url, url, domain, snippet: "" };
    });
}

function buildSourceCardsElement(items = []) {
  const wrap = document.createElement("div");
  wrap.className = "source-cards";

  for (const src of items) {
    const title = String(src?.title || src?.url || "Reference");
    const url = String(src?.url || "").trim();
    const safeUrl = /^https?:\/\//i.test(url) ? url : "";
    let domain = String(src?.domain || "");
    if (!domain) {
      if (safeUrl) {
        try {
          domain = new URL(safeUrl).hostname;
        } catch {
          domain = "source";
        }
      } else {
        domain = "provided";
      }
    }
    const snippet = String(src?.snippet || "");

    const card = document.createElement("article");
    card.className = "source-card";
    card.innerHTML = `
      <div class="source-card-top">
        <span class="source-icon" aria-hidden="true">↗</span>
        <span class="source-domain">${escapeHtml(domain)}</span>
      </div>
      <div class="source-title">
        ${
          safeUrl
            ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(title)}</a>`
            : escapeHtml(title)
        }
      </div>
      ${snippet ? `<p class="source-snippet">${escapeHtml(snippet)}</p>` : ""}
      <div class="source-actions">
        <button type="button" class="pill-btn src-copy">Copy</button>
        <button type="button" class="pill-btn src-save">Save</button>
        <button type="button" class="pill-btn src-share">Share</button>
      </div>
    `;

    card.querySelector(".src-copy")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(safeUrl || title);
        setStatus("Copied source.");
      } catch {
        setStatus("Copy failed.");
      }
    });

    card.querySelector(".src-save")?.addEventListener("click", () => {
      const notes = readJson(KEYS.notes, []);
      notes.unshift({
        id: `n_${Date.now()}`,
        title,
        body: `${snippet}\n${safeUrl}`.trim(),
        createdAt: new Date().toISOString(),
      });
      writeJson(KEYS.notes, notes);
      setStatus("Saved source to notes.");
    });

    card.querySelector(".src-share")?.addEventListener("click", async () => {
      const text = `${title}${safeUrl ? ` — ${safeUrl}` : ""}`;
      if (navigator.share) {
        try {
          await navigator.share({ title, text, url: safeUrl || undefined });
          return;
        } catch (err) {
          if (err?.name === "AbortError") return;
        }
      }
      try {
        await navigator.clipboard?.writeText(text);
        setStatus("Copied share link.");
      } catch {
        setStatus("Share failed.");
      }
    });

    wrap.appendChild(card);
  }

  return wrap;
}

function syncSourcesPanel(items = []) {
  if (!dom.sourcesPanelBody) return;
  dom.sourcesPanelBody.innerHTML = "";
  if (!items.length) {
    dom.sourcesPanelBody.innerHTML = `<p class="source-snippet">No sources attached to this reply yet.</p>`;
    return;
  }
  dom.sourcesPanelBody.appendChild(buildSourceCardsElement(items));
}

function enhanceCodeBlocks(container) {
  container.querySelectorAll("pre").forEach((pre) => {
    if (pre.dataset.enhanced === "1") return;
    pre.dataset.enhanced = "1";
    const codeEl = pre.querySelector("code");
    const rawCode = codeEl ? codeEl.textContent || "" : pre.textContent || "";
    const langMatch = (codeEl?.className || "").match(/language-([\w-]+)/i);
    const lang = (langMatch?.[1] || "code").toLowerCase();

    const bar = document.createElement("div");
    bar.className = "code-toolbar";
    bar.style.cssText = "display:flex;gap:6px;align-items:center;margin-bottom:6px;font-size:12px;";

    const tag = document.createElement("span");
    tag.textContent = lang;
    tag.style.opacity = "0.75";
    bar.appendChild(tag);

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "pill-btn";
    copyBtn.textContent = "Copy";
    copyBtn.onclick = async () => {
      try {
        await navigator.clipboard.writeText(rawCode);
        setStatus("Copied code.");
      } catch {
        setStatus("Copy failed.");
      }
    };
    bar.appendChild(copyBtn);

    const wrapBtn = document.createElement("button");
    wrapBtn.type = "button";
    wrapBtn.className = "pill-btn";
    wrapBtn.textContent = "Wrap";
    wrapBtn.onclick = () => {
      const wrapped = pre.style.whiteSpace === "pre-wrap";
      pre.style.whiteSpace = wrapped ? "pre" : "pre-wrap";
      wrapBtn.textContent = wrapped ? "Wrap" : "Unwrap";
    };
    bar.appendChild(wrapBtn);

    if (lang === "html" || lang === "svg") {
      const runBtn = document.createElement("button");
      runBtn.type = "button";
      runBtn.className = "pill-btn";
      runBtn.textContent = "Preview";
      runBtn.onclick = () => {
        let frame = pre.nextElementSibling;
        if (frame?.classList?.contains("code-preview-frame")) {
          frame.remove();
          runBtn.textContent = "Preview";
          return;
        }
        frame = document.createElement("iframe");
        frame.className = "code-preview-frame";
        frame.sandbox = "allow-scripts";
        frame.style.cssText =
          "width:100%;height:220px;border:1px solid #cbd5e1;border-radius:8px;margin-top:6px;background:#fff;";
        frame.srcdoc = lang === "svg" ? `<div style="display:grid;place-items:center;height:100%;">${rawCode}</div>` : rawCode;
        pre.after(frame);
        runBtn.textContent = "Hide";
      };
      bar.appendChild(runBtn);
    }

    pre.prepend(bar);
  });
}

function renderMessageBody(container, message) {
  const raw = message.content || "";
  if (message.role === "user") {
    container.textContent = raw;
    return;
  }

  const normalized = normalizeMarkdown(raw);
  try {
    if (window.marked && window.DOMPurify) {
      const html = window.marked.parse(normalized, { breaks: true, gfm: true });
      container.innerHTML = window.DOMPurify.sanitize(html);
    } else {
      container.textContent = normalized;
    }
  } catch {
    container.textContent = normalized;
  }

  enhanceCodeBlocks(container);

  if (window.renderMathInElement) {
    try {
      window.renderMathInElement(container, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false },
          { left: "\\[", right: "\\]", display: true },
          { left: "\\(", right: "\\)", display: false },
        ],
        throwOnError: false,
      });
    } catch {}
  }
}

const isAdminUser = (u) =>
  Boolean(u && (u.role === "admin" || u.is_admin === true || u.admin === true || u.roles?.includes("admin")));

const setAuthMode = (m) => {
  state.mode = m === "register" ? "register" : "login";
  dom.authTabLogin?.classList.toggle("active", state.mode === "login");
  dom.authTabRegister?.classList.toggle("active", state.mode === "register");
  if (dom.authSubmitBtn) dom.authSubmitBtn.textContent = state.mode === "register" ? "Register" : "Login";
  setAuthError("");
};

const setUiMode = (m) => {
  state.uiMode = m === "task" ? "task" : "chat";
  dom.modeChatBtn?.classList.toggle("active", state.uiMode === "chat");
  dom.modeTaskBtn?.classList.toggle("active", state.uiMode === "task");
  if (dom.promptInput) {
    dom.promptInput.placeholder =
      state.uiMode === "task"
        ? "Describe a structured task, checklist, or export... (or type /)"
        : "Ask Gezehegn AI anything... (or type / for commands)";
  }
};

const setDepth = (d) => {
  state.depth = DEPTH_CONFIG[d] ? d : "fast";
  state.selectedModel = "";
  const cfg = DEPTH_CONFIG[state.depth];
  if (dom.modelSelect) dom.modelSelect.value = cfg.model;
  setStatus(`Depth: ${state.depth} (${resolveModelForRequest()})`);
};

const syncVisibility = () => {
  const authed = Boolean(state.token);
  dom.authGate?.classList.toggle("hidden", authed);
  dom.appShell?.classList.toggle("hidden", !authed);
  if (dom.userChip) dom.userChip.textContent = state.user?.email || (authed ? "Signed in" : "");
  dom.adminBtn?.classList.toggle("hidden", !isAdminUser(state.user));
};

function stripMarkdownForSpeech(text) {
  return String(text || "")
    .replace(/```[\s\S]*?```/g, " code block omitted ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[#*_~>-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1200);
}

const stopSpeaking = () => {
  voiceRuntime.speaking = false;
  voiceRuntime.pausedBySpeech = false;
  if ("speechSynthesis" in window) speechSynthesis.cancel();
};

const stopLiveVoice = () => {
  voiceRuntime.desiredLive = false;
  state.liveActive = false;
  try {
    state.recognition?.stop();
  } catch {}
  stopSpeaking();
  if (dom.liveToggleBtn) {
    dom.liveToggleBtn.textContent = "Live: Off";
    dom.liveToggleBtn.setAttribute("aria-pressed", "false");
  }
  if (dom.voiceStatus) dom.voiceStatus.textContent = "Voice: idle";
};

const speakText = (text, { onDone = null } = {}) => {
  if (!("speechSynthesis" in window)) {
    onDone?.();
    return;
  }
  const clean = stripMarkdownForSpeech(text);
  if (!clean) {
    onDone?.();
    return;
  }

  if (state.liveActive && state.recognition) {
    voiceRuntime.pausedBySpeech = true;
    try {
      state.recognition.stop();
    } catch {}
  }

  speechSynthesis.cancel();
  voiceRuntime.speaking = true;
  if (dom.voiceStatus) dom.voiceStatus.textContent = "Voice: speaking...";

  const utter = new SpeechSynthesisUtterance(clean);
  utter.lang = state.voicePrefs.lang || "en-US";
  utter.rate = Number(state.voicePrefs.rate) || 1.0;

  const finish = () => {
    voiceRuntime.speaking = false;
    voiceRuntime.lastSpokenAt = Date.now();
    if (voiceRuntime.pausedBySpeech && voiceRuntime.desiredLive) {
      voiceRuntime.pausedBySpeech = false;
      startRecognitionLoop();
    } else if (dom.voiceStatus) {
      dom.voiceStatus.textContent = state.liveActive ? "Voice: listening..." : "Voice: idle";
    }
    onDone?.();
  };

  utter.onend = finish;
  utter.onerror = finish;
  speechSynthesis.speak(utter);
};

function startRecognitionLoop() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    if (dom.voiceStatus) dom.voiceStatus.textContent = "Voice: unsupported browser";
    return;
  }
  if (voiceRuntime.speaking || state.busy) return;

  const rec = new SR();
  rec.lang = state.voicePrefs.lang || "en-US";
  rec.interimResults = false;
  rec.continuous = false;
  rec.maxAlternatives = 1;

  rec.onstart = () => {
    state.liveActive = true;
    if (dom.liveToggleBtn) {
      dom.liveToggleBtn.textContent = "Live: On";
      dom.liveToggleBtn.setAttribute("aria-pressed", "true");
    }
    if (dom.voiceStatus) dom.voiceStatus.textContent = "Voice: listening...";
  };

  rec.onresult = (ev) => {
    const transcript = (ev.results?.[0]?.[0]?.transcript || "").trim();
    if (!transcript || !dom.promptInput) return;
    if (Date.now() - voiceRuntime.lastSpokenAt < 500) return;

    dom.promptInput.value = transcript;
    autoResizePrompt();
    sendMessage({ fromVoice: true });
  };

  rec.onerror = (ev) => {
    if (ev?.error === "not-allowed" || ev?.error === "service-not-allowed") {
      stopLiveVoice();
      setStatus("Microphone permission denied.");
      return;
    }
    if (ev?.error === "no-speech" && voiceRuntime.desiredLive && !state.busy && !voiceRuntime.speaking) {
      setTimeout(() => voiceRuntime.desiredLive && startRecognitionLoop(), 250);
    }
  };

  rec.onend = () => {
    state.liveActive = false;
    if (voiceRuntime.desiredLive && !voiceRuntime.speaking && !state.busy && !voiceRuntime.pausedBySpeech) {
      setTimeout(() => voiceRuntime.desiredLive && startRecognitionLoop(), 250);
    } else if (!voiceRuntime.desiredLive && dom.voiceStatus) {
      dom.voiceStatus.textContent = "Voice: idle";
    }
  };

  state.recognition = rec;
  try {
    rec.start();
  } catch {}
}

function toggleLiveVoice() {
  if (voiceRuntime.desiredLive || state.liveActive) {
    stopLiveVoice();
    return;
  }
  voiceRuntime.desiredLive = true;
  startRecognitionLoop();
}

const resetToFreshSessionForUser = (user) => {
  const saved = readJson(getUserSessionsKey(user), []);
  state.sessions = Array.isArray(saved) ? saved : [];
  state.activeSessionId = "";
  hideOpenPanels();
  if (dom.promptInput) {
    dom.promptInput.value = "";
    autoResizePrompt();
  }
  syncSourcesPanel([]);
  renderSessions();
  renderChat();
  renderChips();
  setStatus("Ready.");
};

const signOut = (reason = "") => {
  stopSpeaking();
  stopLiveVoice();
  hideOpenPanels();
  state.token = "";
  state.user = null;
  state.sessions = [];
  state.activeSessionId = "";
  localStorage.removeItem(KEYS.token);
  localStorage.removeItem(KEYS.user);
  renderSessions();
  renderChat();
  renderChips();
  syncVisibility();
  if (reason) setAuthError(reason);
};

async function apiFetch(path, { method = "GET", body = null, auth = true, retries = 2 } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (auth && state.token) headers.Authorization = `Bearer ${state.token}`;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 60000);
    try {
      const res = await fetch(`${BASE_URL}${path}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : null,
        signal: ctrl.signal,
      });
      const text = await res.text().catch(() => "");
      let data = {};
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = { detail: text };
        }
      }
      if (!res.ok) {
        if (res.status === 401 && auth && path !== "/auth/me") {
          signOut("Session expired. Please sign in again.");
        }
        const msg = formatError(data) || `Request failed (${res.status})`;
        const reqId = data?.request_id ? ` [req: ${data.request_id}]` : "";
        if (attempt < retries && RETRYABLE_STATUSES.has(res.status) && method === "GET") {
          await sleep(600 * (attempt + 1));
          continue;
        }
        throw new Error(`${msg}${reqId}`);
      }
      return data;
    } catch (err) {
      const isAbort = err?.name === "AbortError";
      const isNetwork = err instanceof TypeError;
      if (attempt < retries && (isAbort || isNetwork)) {
        await sleep(700 * (attempt + 1));
        continue;
      }
      console.error(`[apiFetch ${method} ${path}]`, err);
      throw new Error(isAbort ? "Server timed out (Render waking). Try again." : formatError(err));
    } finally {
      clearTimeout(timer);
    }
  }
}

const syncCurrentUser = async () => {
  if (!state.token) return;
  try {
    const me = await apiFetch("/auth/me", { retries: 1 });
    if (me && typeof me === "object") {
      state.user = { ...(state.user || {}), ...(me.user || me) };
      writeJson(KEYS.user, state.user);
      syncVisibility();
    }
  } catch {}
};

const checkServerHealth = async () => {
  setServerStatus("Checking server status...");
  try {
    const res = await fetch(`${BASE_URL}/health`);
    if (res.ok) return setServerStatus("Server online");
    if (res.status === 404) {
      const fallback = await fetch(`${BASE_URL}/docs`);
      if (fallback.ok) return setServerStatus("Server online (add /health route)");
    }
    setServerStatus(`Server status: ${res.status}`);
  } catch {
    setServerStatus("Server waking or unreachable");
  }
};

async function handleAuthSubmit(e) {
  e?.preventDefault();
  setAuthError("");
  const email = dom.authEmail?.value?.trim() || "";
  const password = dom.authPassword?.value || "";
  if (!email || !password) return setAuthError("Please enter both email and password.");

  if (dom.authSubmitBtn) dom.authSubmitBtn.disabled = true;
  try {
    const data = await apiFetch(state.mode === "register" ? "/auth/register" : "/auth/login", {
      method: "POST",
      body: { email, password },
      auth: false,
      retries: 1,
    });
    const token = data.access_token || data.token || "";
    if (!token) throw new Error("No token returned by server.");
    state.token = token;
    state.user = data.user || { email };
    localStorage.setItem(KEYS.token, token);
    writeJson(KEYS.user, state.user);
    await syncCurrentUser();
    syncVisibility();
    resetToFreshSessionForUser(state.user);
    fetch(`${BASE_URL}/health`).catch(() => {});
  } catch (err) {
    setAuthError(formatError(err) || "Authentication failed.");
  } finally {
    if (dom.authSubmitBtn) dom.authSubmitBtn.disabled = false;
  }
}

const closeDrawer = () => {
  dom.drawer?.classList.remove("open");
  dom.backdrop?.classList.add("hidden");
};

const openDrawer = () => {
  dom.drawer?.classList.add("open");
  dom.backdrop?.classList.remove("hidden");
};

const createNewSession = () => {
  const s = {
    id: `s_${Date.now()}`,
    title: "New chat",
    updatedAt: new Date().toISOString(),
    messages: [],
    files: [],
    sources: [],
    documentContext: "",
  };
  state.sessions.unshift(s);
  state.activeSessionId = s.id;
  saveSessions();
  renderSessions();
  renderChat();
  renderChips();
  closeDrawer();
  setStatus("Ready.");
};

function renderSessions() {
  if (!dom.sessionList) return;
  const q = (dom.sessionSearch?.value || "").trim().toLowerCase();
  dom.sessionList.innerHTML = "";
  for (const s of state.sessions.filter((x) => !q || (x.title || "").toLowerCase().includes(q))) {
    const row = document.createElement("div");
    row.className = `hist-item${s.id === state.activeSessionId ? " active" : ""}`;
    const main = document.createElement("div");
    main.className = "hist-main";
    main.innerHTML = `<div class="hist-title">${escapeHtml(s.title || "Chat")}</div><div class="hist-date">${new Date(s.updatedAt || Date.now()).toLocaleString()}</div>`;
    main.onclick = () => {
      state.activeSessionId = s.id;
      saveSessions();
      renderSessions();
      renderChat();
      renderChips();
      closeDrawer();
    };
    main.ondblclick = (ev) => {
      ev.stopPropagation();
      const nextTitle = prompt("Rename chat:", s.title || "Chat");
      if (nextTitle && nextTitle.trim()) {
        s.title = nextTitle.trim().slice(0, 80);
        s.updatedAt = new Date().toISOString();
        saveSessions();
        renderSessions();
      }
    };
    const del = document.createElement("button");
    del.className = "hist-del";
    del.type = "button";
    del.textContent = "✕";
    del.onclick = (ev) => {
      ev.stopPropagation();
      state.sessions = state.sessions.filter((x) => x.id !== s.id);
      if (state.activeSessionId === s.id) state.activeSessionId = state.sessions[0]?.id || "";
      saveSessions();
      renderSessions();
      renderChat();
      renderChips();
    };
    row.append(main, del);
    dom.sessionList.appendChild(row);
  }
}

function downloadBlob(content, filename, mimeType) {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}

function saveMessageAsDoc(message, sessionTitle = "reply") {
  const base = (sessionTitle || "reply").replace(/[^\w-]+/g, "_");
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(base)}</title></head><body>${
    window.marked && window.DOMPurify
      ? window.DOMPurify.sanitize(window.marked.parse(normalizeMarkdown(message.content || ""), { breaks: true, gfm: true }))
      : `<pre>${escapeHtml(message.content || "")}</pre>`
  }</body></html>`;
  downloadBlob(`\ufeff${html}`, `${base}.doc`, "application/msword;charset=utf-8");
}

function printMessageAsPdf(message, sessionTitle = "Gezehegn AI Reply") {
  const win = window.open("", "_blank", "width=820,height=700");
  if (!win) return print();
  const bodyHtml =
    window.marked && window.DOMPurify
      ? window.DOMPurify.sanitize(window.marked.parse(normalizeMarkdown(message.content || ""), { breaks: true, gfm: true }))
      : `<pre>${escapeHtml(message.content || "")}</pre>`;
  win.document.write(
    `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(sessionTitle)}</title><style>body{font-family:system-ui,Arial,sans-serif;max-width:760px;margin:32px auto;line-height:1.6;color:#0f172a;}pre{white-space:pre-wrap;}</style></head><body>${bodyHtml}</body></html>`
  );
  win.document.close();
  win.focus();
  win.print();
}

async function shareMessage(message) {
  const text = message.content || "";
  if (navigator.share) {
    try {
      await navigator.share({ title: "Gezehegn AI", text });
      setStatus("Shared.");
      return;
    } catch (err) {
      if (err?.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    setStatus("Copied shareable text to clipboard.");
  } catch {
    setStatus("Share not supported in this browser.");
  }
}

async function regenerateAssistantMessage(session, msgIndex) {
  if (state.busy) return;
  let promptText = "";
  for (let i = msgIndex - 1; i >= 0; i--) {
    if (session.messages[i]?.role === "user") {
      promptText = session.messages[i].content || "";
      break;
    }
  }
  if (!promptText) return setStatus("No earlier prompt to redo.");

  const history = buildHistoryPayload(session).slice(0, -1);
  const target = session.messages[msgIndex];
  if (!target) return;

  const priorVersions =
    Array.isArray(target.versions) && target.versions.length
      ? [...target.versions]
      : target.content && target.content !== "Thinking..."
        ? [target.content]
        : [];

  target.content = "Thinking...";
  session.updatedAt = new Date().toISOString();
  saveSessions();
  renderChat();

  state.busy = true;
  syncSendButton();
  setStatus("Regenerating...");
  try {
    const depthCfg = DEPTH_CONFIG[state.depth] || DEPTH_CONFIG.fast;
    const { fileIds, attachments } = buildSessionPayloadFiles(session);
    const sources = Array.isArray(session.sources) ? session.sources : [];
    const candidates = getModelCandidates(resolveModelForRequest());
    let data = null;
    let lastErr = null;

    for (const modelName of candidates) {
      try {
        data = await apiFetch("/chat", {
          method: "POST",
          retries: 0,
          body: {
            prompt: promptText,
            history,
            document_context: session.documentContext || null,
            ...getClientTimeMeta(),
            model: modelName,
            max_output_tokens: depthCfg.max_output_tokens,
            save_file: false,
            personal_mode: Boolean(dom.personalToggle?.checked),
            web_search: Boolean(dom.webSearchToggle?.checked),
            mode: dom.aiMode?.value || "general",
            output_format: state.uiMode === "task" ? "task" : "text",
            skill_instruction: depthCfg.skill_instruction,
            attachments,
            file_ids: fileIds,
            sources,
          },
        });
        break;
      } catch (err) {
        lastErr = err;
      }
    }
    if (!data) throw lastErr || new Error("Regeneration failed.");

    const reply = data.reply || data.response || data.answer;
    const nextContent = typeof reply === "string" ? reply : formatError(reply || data);
    target.versions = [...priorVersions, nextContent];
    target.versionIndex = target.versions.length - 1;
    target.content = nextContent;
    target.sources_detail = Array.isArray(data.sources_detail) ? data.sources_detail : [];
    target.sources = sources;
    setStatus("Ready.");
  } catch (err) {
    target.content = `Error: ${formatError(err)}`;
    setStatus("Error.");
  } finally {
    state.busy = false;
    syncSendButton();
    session.updatedAt = new Date().toISOString();
    saveSessions();
    renderChat();
  }
}

function renderChat() {
  if (!dom.chatScroll) return;
  ensureUxOverlays();
  const s = getActiveSession();
  const q = (dom.chatSearch?.value || "").trim().toLowerCase();
  const msgs = q ? s.messages.filter((m) => (m.content || "").toLowerCase().includes(q)) : s.messages;
  dom.welcome?.classList.toggle("hidden", msgs.length > 0);

  Array.from(dom.chatScroll.children).forEach((child) => {
    if (child !== dom.welcome && child !== dom.scrollBottomBtn) child.remove();
  });

  if (!msgs.length && dom.welcome) {
    syncSourcesPanel([]);
    if (!dom.welcome.parentElement) dom.chatScroll.prepend(dom.welcome);
    syncScrollBottomBtn();
    return;
  }

  let latestSources = [];
  for (let idx = 0; idx < msgs.length; idx++) {
    const m = msgs[idx];
    const bubble = document.createElement("div");
    bubble.className = `msg ${m.role === "user" ? "user" : "bot"}`;
    bubble.innerHTML = `<div class="meta">${m.role === "user" ? "You" : "Gezehegn AI"}</div><div class="body"></div>`;
    renderMessageBody(bubble.querySelector(".body"), m);

    if (m.role !== "user") {
      const items = normalizeSourceItems(m.sources_detail, m.sources);
      if (items.length) {
        latestSources = items;
        bubble.appendChild(buildSourceCardsElement(items));
      }

      const actions = document.createElement("div");
      actions.className = "msg-actions";

      const mkBtn = (label, title, active, onClick) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `icon-action${active ? " active" : ""}`;
        b.textContent = label;
        b.title = title;
        b.setAttribute("aria-label", title);
        b.onclick = onClick;
        return b;
      };

      if (Array.isArray(m.versions) && m.versions.length > 1) {
        const cur = Number.isInteger(m.versionIndex) ? m.versionIndex : m.versions.length - 1;
        const prevBtn = mkBtn("‹", "Previous version", false, () => {
          m.versionIndex = Math.max(0, cur - 1);
          m.content = m.versions[m.versionIndex];
          saveSessions();
          renderChat();
        });
        const verLabel = document.createElement("span");
        verLabel.className = "msg-ver";
        verLabel.textContent = `v${cur + 1}/${m.versions.length}`;
        const nextBtn = mkBtn("›", "Next version", false, () => {
          m.versionIndex = Math.min(m.versions.length - 1, cur + 1);
          m.content = m.versions[m.versionIndex];
          saveSessions();
          renderChat();
        });
        actions.append(prevBtn, verLabel, nextBtn);
      }

      const likeBtn = mkBtn("👍", "Good response", m.feedback === "up", () => {
        m.feedback = m.feedback === "up" ? null : "up";
        saveSessions();
        renderChat();
      });
      const dislikeBtn = mkBtn("👎", "Bad response", m.feedback === "down", () => {
        m.feedback = m.feedback === "down" ? null : "down";
        saveSessions();
        renderChat();
      });
      const redoBtn = mkBtn("↻", "Redo response", false, () => regenerateAssistantMessage(s, idx));
      const copyBtn = mkBtn("⧉", "Copy response", false, async () => {
        try {
          await navigator.clipboard.writeText(m.content || "");
          setStatus("Copied response.");
        } catch {
          setStatus("Copy failed.");
        }
      });

      const moreWrap = document.createElement("div");
      moreWrap.className = "msg-more-wrap";
      const moreBtn = mkBtn("•••", "More actions", false, (ev) => {
        ev.stopPropagation();
        document.querySelectorAll(".msg-more-menu").forEach((el) => {
          if (el !== menu) el.classList.add("hidden");
        });
        menu.classList.toggle("hidden");
      });

      const menu = document.createElement("div");
      menu.className = "msg-more-menu hidden";
      const addItem = (label, onClick, danger = false) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = `msg-more-item${danger ? " danger" : ""}`;
        item.textContent = label;
        item.onclick = (ev) => {
          ev.stopPropagation();
          menu.classList.add("hidden");
          onClick();
        };
        menu.appendChild(item);
      };

      addItem("Save as DOC", () => saveMessageAsDoc(m, s.title));
      addItem("Save as PDF", () => printMessageAsPdf(m, s.title));
      addItem("Share", () => shareMessage(m));
      addItem("Save as Note", () => {
        const notes = readJson(KEYS.notes, []);
        notes.unshift({
          id: `n_${Date.now()}`,
          title: s.title || "Summary Note",
          body: m.content || "",
          createdAt: new Date().toISOString(),
        });
        writeJson(KEYS.notes, notes);
        setStatus("Saved to local notes.");
      });
      const sep = document.createElement("hr");
      sep.className = "msg-more-sep";
      menu.appendChild(sep);
      addItem("Read aloud", () => speakText(m.content || ""));
      addItem("Copy Markdown", async () => {
        try {
          await navigator.clipboard.writeText(normalizeMarkdown(m.content || ""));
          setStatus("Copied Markdown.");
        } catch {
          setStatus("Copy failed.");
        }
      });
      addItem(
        "Delete message",
        () => {
          const realIdx = s.messages.indexOf(m);
          if (realIdx !== -1) s.messages.splice(realIdx, 1);
          saveSessions();
          renderChat();
        },
        true
      );

      moreWrap.append(moreBtn, menu);
      actions.append(likeBtn, dislikeBtn, redoBtn, copyBtn, moreWrap);
      bubble.appendChild(actions);
    }
    if (dom.scrollBottomBtn) dom.chatScroll.insertBefore(bubble, dom.scrollBottomBtn);
    else dom.chatScroll.appendChild(bubble);
  }
  syncSourcesPanel(latestSources);
  if (state.autoScrollLocked) dom.chatScroll.scrollTop = dom.chatScroll.scrollHeight;
  syncScrollBottomBtn();
}

function renderChips() {
  if (!dom.chips) return;
  const s = getActiveSession();
  dom.chips.innerHTML = "";

  if (s.documentContext) {
    const docChip = document.createElement("span");
    docChip.className = "chip";
    docChip.innerHTML = `Doc context active <button type="button" aria-label="Clear doc context">×</button>`;
    docChip.querySelector("button").onclick = () => {
      s.documentContext = "";
      saveSessions();
      renderChips();
      setStatus("Cleared document context.");
    };
    dom.chips.appendChild(docChip);
  }

  s.sources.forEach((src, idx) => {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.innerHTML = `Source: ${escapeHtml(src)} <button type="button" aria-label="Remove">×</button>`;
    chip.querySelector("button").onclick = () => {
      s.sources.splice(idx, 1);
      saveSessions();
      renderChips();
    };
    dom.chips.appendChild(chip);
  });

  s.files.forEach((f, idx) => {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.innerHTML = `${escapeHtml(f.name)} <button type="button" aria-label="Remove">×</button>`;
    chip.querySelector("button").onclick = () => {
      s.files.splice(idx, 1);
      saveSessions();
      renderChips();
      setStatus(`${s.files.length} file(s) attached to this chat.`);
    };
    dom.chips.appendChild(chip);
  });

  if (s.files.length > 1) {
    const clearFilesBtn = document.createElement("button");
    clearFilesBtn.type = "button";
    clearFilesBtn.className = "pill-btn";
    clearFilesBtn.textContent = "Clear files";
    clearFilesBtn.onclick = () => {
      s.files = [];
      saveSessions();
      renderChips();
      setStatus("Cleared attached files.");
    };
    dom.chips.appendChild(clearFilesBtn);
  }
}

const fileToDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ""));
    r.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    r.readAsDataURL(file);
  });

function uploadLargeFileOnce(file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${BASE_URL}/upload`);
    xhr.timeout = 10 * 60 * 1000;
    if (state.token) xhr.setRequestHeader("Authorization", `Bearer ${state.token}`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || "{}");
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else {
          if (xhr.status === 401) signOut("Session expired. Please sign in again.");
          const err = new Error(formatError(data) || `Upload failed (${xhr.status})`);
          err.status = xhr.status;
          reject(err);
        }
      } catch {
        const err = new Error(`Upload failed (${xhr.status})`);
        err.status = xhr.status;
        reject(err);
      }
    };
    xhr.onerror = () => reject(new Error("Network error during file upload."));
    xhr.ontimeout = () => reject(new Error("Upload timed out."));
    const form = new FormData();
    form.append("files", file, file.name);
    xhr.send(form);
  });
}

async function uploadLargeFile(file, onProgress, retries = 1) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await uploadLargeFileOnce(file, onProgress);
    } catch (err) {
      const retryable = !err?.status || RETRYABLE_STATUSES.has(err.status);
      if (attempt < retries && retryable) {
        await sleep(800 * (attempt + 1));
        continue;
      }
      throw err;
    }
  }
}

async function handleFileSelection(files) {
  if (state.readingFiles) return;
  const s = getActiveSession();
  const list = Array.from(files || []);
  const remaining = MAX_FILES_PER_CHAT - s.files.length;
  if (remaining <= 0) return setStatus(`Limit reached (${MAX_FILES_PER_CHAT} files per chat).`);

  const batch = list.slice(0, remaining);
  state.readingFiles = true;
  let added = 0;
  let lastError = "";
  const extractedParts = [];

  try {
    for (const file of batch) {
      try {
        if (file.size > LARGE_UPLOAD_THRESHOLD) {
          setStatus(`Uploading ${file.name} (${added + 1}/${batch.length})...`);
          const uploadedRes = await uploadLargeFile(file, (pct) => setStatus(`Uploading ${file.name} (${pct}%)...`));
          const uploaded = Array.isArray(uploadedRes?.uploaded) ? uploadedRes.uploaded[0] : uploadedRes;
          if (uploaded?.extracted_text) {
            extractedParts.push(`[${uploaded.original_name || file.name}]\n${uploaded.extracted_text}`);
          }
          s.files.push({
            name: uploaded?.original_name || uploaded?.name || file.name,
            mime_type: uploaded?.mime_type || file.type || "application/octet-stream",
            size: uploaded?.bytes ?? uploaded?.size ?? file.size,
            file_id: uploaded?.stored_name || uploaded?.file_id,
          });
        } else {
          const b64 = (await fileToDataUrl(file)).split(",")[1] || "";
          if (!b64) {
            lastError = `Could not encode ${file.name}.`;
            continue;
          }
          s.files.push({
            name: file.name,
            mime_type: file.type || "application/octet-stream",
            size: file.size || 0,
            data_base64: b64,
          });
          if (file.name.toLowerCase().endsWith(".docx") && state.token) {
            const form = new FormData();
            form.append("files", file, file.name);
            const res = await fetch(`${BASE_URL}/upload`, {
              method: "POST",
              headers: { Authorization: `Bearer ${state.token}` },
              body: form,
            });
            if (res.ok) {
              const upData = await res.json().catch(() => ({}));
              const first = Array.isArray(upData.uploaded) ? upData.uploaded[0] : null;
              if (first?.extracted_text) {
                extractedParts.push(`[${file.name}]\n${first.extracted_text}`);
              }
            }
          }
        }
        added++;
      } catch (err) {
        console.error(`[upload ${file.name}]`, err);
        lastError = `${file.name}: ${formatError(err)}`;
      }
    }
    if (extractedParts.length) {
      s.documentContext = [s.documentContext, ...extractedParts]
        .filter(Boolean)
        .join("\n\n")
        .slice(-MAX_DOC_CHARS);
    }
    saveSessions();
    renderChips();
    if (lastError) {
      setStatus(added ? `Added ${added}; error on ${lastError}` : lastError);
    } else if (added) {
      setStatus(`${s.files.length} file(s) attached to this chat.`);
    }
  } finally {
    state.readingFiles = false;
  }
}

function handleSlashCommand(rawText, session) {
  const cmd = rawText.trim().toLowerCase();
  if (cmd === "/new") {
    if (dom.promptInput) dom.promptInput.value = "";
    createNewSession();
    return true;
  }
  if (cmd === "/clear") {
    if (dom.promptInput) dom.promptInput.value = "";
    session.messages = [];
    session.updatedAt = new Date().toISOString();
    saveSessions();
    renderChat();
    setStatus("Cleared chat.");
    return true;
  }
  if (cmd === "/sources") {
    if (dom.promptInput) dom.promptInput.value = "";
    setSourcesPanelOpen(true);
    return true;
  }
  if (cmd === "/export-md") {
    if (dom.promptInput) dom.promptInput.value = "";
    exportSession("md");
    return true;
  }
  if (cmd === "/fast") {
    if (dom.promptInput) dom.promptInput.value = "";
    setDepth("fast");
    return true;
  }
  if (cmd === "/balanced") {
    if (dom.promptInput) dom.promptInput.value = "";
    setDepth("balanced");
    return true;
  }
  if (cmd === "/deep") {
    if (dom.promptInput) dom.promptInput.value = "";
    setDepth("deep");
    return true;
  }
  if (cmd === "/redo") {
    if (dom.promptInput) dom.promptInput.value = "";
    for (let i = session.messages.length - 1; i >= 0; i--) {
      if (session.messages[i]?.role === "assistant") {
        regenerateAssistantMessage(session, i);
        return true;
      }
    }
    setStatus("No assistant reply to redo.");
    return true;
  }
  return false;
}

async function streamWithModel(modelName, basePayload, bot, ctrl, startedAt, flushStreamText) {
  const res = await fetch(`${BASE_URL}/chat/stream`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
      ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
    },
    body: JSON.stringify({ ...basePayload, model: modelName }),
    signal: ctrl.signal,
  });

  if (res.status === 401) {
    signOut("Session expired. Please sign in again.");
    throw new Error("Session expired.");
  }
  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "");
    throw new Error(errText || `Request failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let streamedText = "";
  let doneSignal = false;

  while (!doneSignal) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
    const frames = buffer.split("\n\n");
    buffer = frames.pop() || "";

    for (const frame of frames) {
      const dataLines = frame
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim());
      if (!dataLines.length) continue;

      const raw = dataLines.join("\n");
      if (!raw) continue;
      if (raw === "[DONE]") {
        doneSignal = true;
        break;
      }

      let evt = null;
      try {
        evt = JSON.parse(raw);
      } catch {
        continue;
      }
      if (evt.error) throw new Error(evt.error);
      if (Array.isArray(evt.sources_detail)) {
        bot.sources_detail = evt.sources_detail;
        syncSourcesPanel(evt.sources_detail);
      }
      if (evt.saved_files) {
        bot.saved_files = evt.saved_files;
      }
      if (typeof evt.delta === "string" && evt.delta.length > 0) {
        streamedText += evt.delta;
        bot.content = streamedText;
        const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
        const words = streamedText.trim().split(/\s+/).filter(Boolean).length;
        setStatus(`${modelName} · ${elapsed}s · ${words}w`);
        flushStreamText(false);
      }
    }
  }
  return streamedText;
}

async function sendMessage({ fromVoice = false } = {}) {
  if (state.busy) return;
  hideSlashMenu();
  const s = getActiveSession();
  const text = (dom.promptInput?.value || "").trim();
  if (text.startsWith("/") && handleSlashCommand(text, s)) return;

  const { fileIds, attachments } = buildSessionPayloadFiles(s);

  if (!text && !fileIds.length && !attachments.length && !s.documentContext) {
    return setStatus("Attach a readable file or enter a prompt.");
  }

  const history = buildHistoryPayload(s);
  if (!s.messages.length && text) s.title = text.slice(0, 48);
  const names = s.files.map((f) => f.name);
  const sources = Array.isArray(s.sources) ? [...s.sources] : [];
  s.messages.push({
    role: "user",
    content: names.length ? `${text || "[Attachment]"} (${names.join(", ")})` : text,
    sources,
  });
  const bot = { role: "assistant", content: "Thinking...", sources, sources_detail: [] };
  s.messages.push(bot);
  s.updatedAt = new Date().toISOString();

  const prevPrompt = dom.promptInput ? dom.promptInput.value : "";
  if (dom.promptInput) {
    dom.promptInput.value = "";
    autoResizePrompt();
  }
  state.autoScrollLocked = true;
  renderSessions();
  renderChat();

  const ctrl = new AbortController();
  state.busy = true;
  state.streamController = ctrl;
  syncSendButton();

  const depthCfg = DEPTH_CONFIG[state.depth] || DEPTH_CONFIG.fast;
  const candidates = getModelCandidates(resolveModelForRequest());
  const startedAt = Date.now();
  setStatus(`Streaming (${candidates[0]}) · 0.0s`);
  let rafId = null;
  let lastRenderAt = 0;

  const flushStreamText = (force = false) => {
    const now = Date.now();
    if (!force && now - lastRenderAt < STREAM_RENDER_INTERVAL_MS) return;
    lastRenderAt = now;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      const botBubbles = dom.chatScroll?.querySelectorAll(".msg.bot");
      const lastBotBody = botBubbles?.[botBubbles.length - 1]?.querySelector(".body");
      if (lastBotBody) {
        renderMessageBody(lastBotBody, bot);
        if (state.autoScrollLocked && dom.chatScroll) {
          dom.chatScroll.scrollTop = dom.chatScroll.scrollHeight;
        }
        syncScrollBottomBtn();
      }
    });
  };

  try {
    const basePayload = {
      prompt: text || `Analyze attached file(s): ${names.join(", ")}`,
      history,
      document_context: s.documentContext || null,
      ...getClientTimeMeta(),
      max_output_tokens: depthCfg.max_output_tokens,
      save_file: false,
      personal_mode: Boolean(dom.personalToggle?.checked),
      web_search: Boolean(dom.webSearchToggle?.checked),
      mode: dom.aiMode?.value || "general",
      output_format: state.uiMode === "task" ? "task" : "text",
      skill_instruction: depthCfg.skill_instruction,
      attachments,
      file_ids: fileIds,
      sources,
    };

    let streamedText = "";
    let lastErr = null;
    for (let i = 0; i < candidates.length; i++) {
      const modelName = candidates[i];
      try {
        streamedText = await streamWithModel(modelName, basePayload, bot, ctrl, startedAt, flushStreamText);
        lastErr = null;
        break;
      } catch (err) {
        if (err?.name === "AbortError") throw err;
        lastErr = err;
        if (i < candidates.length - 1) {
          const waitMs = /503|overloaded|unavailable/i.test(String(err?.message || "")) ? 900 : 250;
          setStatus(`Fallback to ${candidates[i + 1]}...`);
          await sleep(waitMs);
        }
      }
    }
    if (lastErr) throw lastErr;

    if (rafId) cancelAnimationFrame(rafId);
    if (!bot.content || bot.content === "Thinking...") {
      bot.content = streamedText || "Empty response.";
    }
    bot.versions = [bot.content];
    bot.versionIndex = 0;
    const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
    setStatus(`Ready · ${elapsed}s`);
  } catch (err) {
    if (rafId) cancelAnimationFrame(rafId);
    if (err?.name === "AbortError") {
      if (!bot.content || bot.content === "Thinking...") {
        bot.content = "Generation stopped.";
      } else {
        bot.content = `${bot.content}\n\n*(Stopped)*`;
      }
      setStatus("Stopped.");
    } else {
      if (dom.promptInput && !dom.promptInput.value) {
        dom.promptInput.value = prevPrompt;
        autoResizePrompt();
      }
      bot.content = `Error: ${formatError(err)}`;
      setStatus("Error.");
    }
  } finally {
    state.busy = false;
    state.streamController = null;
    syncSendButton();
    s.updatedAt = new Date().toISOString();
    saveSessions();
    renderChat();
    if ((state.voicePrefs.autoSpeak || fromVoice) && bot.content && !bot.content.startsWith("Error:")) {
      speakText(bot.content);
    } else if (voiceRuntime.desiredLive && !voiceRuntime.speaking) {
      startRecognitionLoop();
    }
  }
}

function exportSession(format) {
  const s = getActiveSession();
  const base = (s.title || "chat").replace(/[^\w-]+/g, "_");
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const map = {
    json: [JSON.stringify(s, null, 2), "application/json"],
    md: [
      s.messages.map((m) => `### ${m.role === "user" ? "You" : "Gezehegn AI"}\n\n${m.content}`).join("\n\n---\n\n"),
      "text/markdown;charset=utf-8",
    ],
    csv: [["role,content", ...s.messages.map((m) => `${esc(m.role)},${esc(m.content)}`)].join("\n"), "text/csv;charset=utf-8"],
    txt: [s.messages.map((m) => `${m.role}: ${m.content}`).join("\n\n"), "text/plain;charset=utf-8"],
  };
  const [content, type] = map[format] || map.txt;
  downloadBlob(content, `${base}.${format}`, type);
}

function refreshAdminUsers() {
  if (!dom.adminUsersBody) return;
  apiFetch("/admin/users")
    .then((data) => {
      const users = Array.isArray(data) ? data : data.users || [];
      dom.adminUsersBody.innerHTML = users
        .map(
          (u) => `
      <tr data-user-id="${escapeHtml(u.id ?? "")}">
        <td>${escapeHtml(u.id ?? "")}</td>
        <td>${escapeHtml(u.email ?? "")}</td>
        <td><input class="adm-role" type="text" value="${escapeHtml(u.role ?? "")}" /></td>
        <td><input class="adm-active" type="checkbox" ${u.is_active ?? u.active ? "checked" : ""} /></td>
        <td><input class="adm-img" type="checkbox" ${u.can_image ? "checked" : ""} /></td>
        <td><input class="adm-chat-lim" type="number" value="${escapeHtml(u.daily_chat_limit ?? u.chat_per_day ?? "")}" /></td>
        <td><input class="adm-img-lim" type="number" value="${escapeHtml(u.daily_image_limit ?? u.img_per_day ?? "")}" /></td>
        <td><button type="button" class="pill-btn adm-save">Save</button></td>
      </tr>`
        )
        .join("");

      dom.adminUsersBody.querySelectorAll(".adm-save").forEach((btn) => {
        btn.onclick = async () => {
          const tr = btn.closest("tr");
          const id = tr?.dataset.userId;
          if (!id) return;
          btn.disabled = true;
          try {
            await apiFetch(`/admin/users/${encodeURIComponent(id)}`, {
              method: "PATCH",
              retries: 0,
              body: {
                role: tr.querySelector(".adm-role")?.value?.trim() || "user",
                is_active: Boolean(tr.querySelector(".adm-active")?.checked),
                can_image: Boolean(tr.querySelector(".adm-img")?.checked),
                daily_chat_limit: Number(tr.querySelector(".adm-chat-lim")?.value) || 0,
                daily_image_limit: Number(tr.querySelector(".adm-img-lim")?.value) || 0,
              },
            });
            setStatus(`Saved user ${id}.`);
          } catch (err) {
            setStatus(`Save failed: ${formatError(err)}`);
          } finally {
            btn.disabled = false;
          }
        };
      });
    })
    .catch((err) => {
      dom.adminUsersBody.innerHTML = `<tr><td colspan="8">${escapeHtml(formatError(err) || "Failed to load users")}</td></tr>`;
    });
}

function bindEvents() {
  if (state.eventsBound) return;
  state.eventsBound = true;
  ensureUxOverlays();

  dom.authTabLogin?.addEventListener("click", () => setAuthMode("login"));
  dom.authTabRegister?.addEventListener("click", () => setAuthMode("register"));
  (dom.authForm || dom.authSubmitBtn)?.addEventListener(dom.authForm ? "submit" : "click", handleAuthSubmit);
  dom.signOutBtn?.addEventListener("click", () => signOut());
  dom.modeChatBtn?.addEventListener("click", () => setUiMode("chat"));
  dom.modeTaskBtn?.addEventListener("click", () => setUiMode("task"));
  dom.statusActionBtn?.addEventListener("click", createNewSession);

  if (dom.modelSelect) {
    dom.modelSelect.value = resolveModelForRequest();
    dom.modelSelect.addEventListener("change", () => {
      const val = dom.modelSelect.value;
      state.selectedModel = MODEL_ALLOWLIST.has(val) ? val : "";
      setStatus(`Model: ${resolveModelForRequest()}`);
    });
  }

  dom.welcome?.addEventListener("click", (e) => {
    const card = e.target.closest?.(".starter-card");
    if (!card) return;
    const starterPrompt = card.dataset.prompt || card.textContent?.trim() || "";
    if (!starterPrompt || !dom.promptInput) return;
    dom.promptInput.value = starterPrompt;
    autoResizePrompt();
    sendMessage();
  });

  dom.chatScroll?.addEventListener("scroll", () => {
    state.autoScrollLocked = isNearBottom();
    syncScrollBottomBtn();
  });

  dom.toggleSourcesBtn?.addEventListener("click", () => {
    const isOpen = dom.sourcesPanel && !dom.sourcesPanel.classList.contains("hidden");
    setSourcesPanelOpen(!isOpen);
  });
  dom.closeSourcesBtn?.addEventListener("click", () => setSourcesPanelOpen(false));

  dom.adminBtn?.addEventListener("click", async () => {
    dom.adminPanel?.classList.toggle("hidden");
    if (!dom.adminPanel?.classList.contains("hidden")) refreshAdminUsers();
  });
  dom.refreshUsersBtn?.addEventListener("click", refreshAdminUsers);

  dom.menuBtn?.addEventListener("click", openDrawer);
  dom.closeDrawerBtn?.addEventListener("click", closeDrawer);
  dom.backdrop?.addEventListener("click", () => {
    closeDrawer();
    dom.toolsMenu?.classList.add("hidden");
    dom.voicePopover?.classList.add("hidden");
    hideSlashMenu();
    document.querySelectorAll(".msg-more-menu").forEach((el) => el.classList.add("hidden"));
  });

  document.addEventListener("click", (e) => {
    if (dom.toolsMenu && !dom.toolsMenu.contains(e.target) && !dom.toolsBtn?.contains(e.target)) {
      dom.toolsMenu.classList.add("hidden");
    }
    if (dom.voicePopover && !dom.voicePopover.contains(e.target) && !dom.voiceMenuBtn?.contains(e.target)) {
      dom.voicePopover.classList.add("hidden");
      dom.voiceMenuBtn?.setAttribute("aria-expanded", "false");
    }
    if (dom.slashMenu && !dom.slashMenu.contains(e.target) && e.target !== dom.promptInput) {
      hideSlashMenu();
    }
    if (!e.target.closest?.(".msg-more-wrap")) {
      document.querySelectorAll(".msg-more-menu").forEach((el) => el.classList.add("hidden"));
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      hideOpenPanels();
      if (state.busy && state.streamController) state.streamController.abort();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openDrawer();
      dom.sessionSearch?.focus();
    } else if (e.altKey && e.key.toLowerCase() === "n") {
      e.preventDefault();
      createNewSession();
    }
  });

  dom.newChatBtn?.addEventListener("click", createNewSession);
  dom.clearBtn?.addEventListener("click", () => {
    const s = getActiveSession();
    s.messages = [];
    s.updatedAt = new Date().toISOString();
    saveSessions();
    renderChat();
  });
  dom.sessionSearch?.addEventListener("input", renderSessions);
  dom.chatSearch?.addEventListener("input", renderChat);

  dom.expPdf?.addEventListener("click", () => print());
  dom.expTxt?.addEventListener("click", () => exportSession("txt"));
  dom.exportMdBtn?.addEventListener("click", () => exportSession("md"));
  dom.exportJsonBtn?.addEventListener("click", () => exportSession("json"));
  dom.expCsv?.addEventListener("click", () => exportSession("csv"));

  dom.sendBtn?.addEventListener("click", () => {
    if (state.busy && state.streamController) {
      state.streamController.abort();
      return;
    }
    sendMessage();
  });
  dom.promptInput?.addEventListener("input", () => {
    autoResizePrompt();
    renderSlashMenu();
  });
  dom.promptInput?.addEventListener("keydown", (e) => {
    if (dom.slashMenu && !dom.slashMenu.classList.contains("hidden") && state.slashFiltered.length) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        state.slashIndex = (state.slashIndex + 1) % state.slashFiltered.length;
        renderSlashMenu();
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        state.slashIndex = (state.slashIndex - 1 + state.slashFiltered.length) % state.slashFiltered.length;
        renderSlashMenu();
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        const chosen = state.slashFiltered[state.slashIndex];
        if (chosen) {
          dom.promptInput.value = chosen.cmd;
          hideSlashMenu();
          handleSlashCommand(chosen.cmd, getActiveSession());
        }
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  dom.attachBtn?.addEventListener("click", () => dom.fileInput?.click());
  dom.fileInput?.addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length) await handleFileSelection(files);
  });

  if (dom.composerCard) {
    dom.composerCard.addEventListener("dragover", (e) => {
      if (!e.dataTransfer?.types?.includes("Files")) return;
      e.preventDefault();
      dom.composerCard.classList.add("drag-over");
      setStatus("Drop files to attach to this chat.");
    });
    dom.composerCard.addEventListener("dragleave", () => {
      dom.composerCard.classList.remove("drag-over");
    });
    dom.composerCard.addEventListener("drop", async (e) => {
      dom.composerCard.classList.remove("drag-over");
      const files = Array.from(e.dataTransfer?.files || []);
      if (!files.length) return;
      e.preventDefault();
      await handleFileSelection(files);
    });
  }

  dom.toolsBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    dom.toolsMenu?.classList.toggle("hidden");
  });
  dom.menuUploadBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    dom.toolsMenu?.classList.add("hidden");
    dom.fileInput?.click();
  });
  dom.menuSourceBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    dom.toolsMenu?.classList.add("hidden");
    const src = prompt("Enter a source URL or citation:");
    if (src && src.trim()) {
      const s = getActiveSession();
      s.sources.push(src.trim());
      saveSessions();
      renderChips();
      setStatus(`Added source (${s.sources.length}).`);
    }
  });

  dom.micBtn?.addEventListener("click", toggleLiveVoice);
  dom.voiceMenuBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    const hidden = dom.voicePopover?.classList.toggle("hidden");
    dom.voiceMenuBtn?.setAttribute("aria-expanded", String(!hidden));
  });
  dom.liveToggleBtn?.addEventListener("click", toggleLiveVoice);
  dom.stopVoiceBtn?.addEventListener("click", () => {
    stopSpeaking();
    stopLiveVoice();
  });

  if (dom.autoSpeakToggle) {
    dom.autoSpeakToggle.checked = Boolean(state.voicePrefs.autoSpeak);
    dom.autoSpeakToggle.onchange = () => saveVoicePrefs({ autoSpeak: dom.autoSpeakToggle.checked });
  }
  if (dom.voiceLangSelect) {
    dom.voiceLangSelect.value = state.voicePrefs.lang || "en-US";
    dom.voiceLangSelect.onchange = () => saveVoicePrefs({ lang: dom.voiceLangSelect.value });
  }
  if (dom.voiceRateInput) {
    dom.voiceRateInput.value = String(state.voicePrefs.rate || 1.0);
    dom.voiceRateInput.onchange = () => saveVoicePrefs({ rate: Number(dom.voiceRateInput.value) || 1.0 });
  }
}

setAuthMode("login");
setUiMode("chat");
hideOpenPanels();
syncVisibility();
bindEvents();
autoResizePrompt();
renderSessions();
renderChat();
renderChips();
checkServerHealth();
syncCurrentUser();
