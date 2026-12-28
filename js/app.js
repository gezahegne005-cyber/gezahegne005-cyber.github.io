import { API_BASE, BACKEND_URL } from "./config.js";

const STORAGE_KEYS = {
  token: "gezahegn_ai_token",
  user: "gezahegn_ai_user",
  sessions: "gezahegn_ai_sessions_v1",
  activeId: "gezahegn_ai_active_session",
  voicePrefs: "gezahegn_ai_voice_prefs",
};

const DEFAULT_BASE =
  (typeof API_BASE === "string" && API_BASE.trim()) ||
  (typeof BACKEND_URL === "string" && BACKEND_URL.trim()) ||
  "https://gezahegn-ai-backend.onrender.com";

const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024; // 2 MB inline payload guard

function $(id) {
  return document.getElementById(id);
}

function formatError(err) {
  if (!err) return "Unknown error";
  if (typeof err === "string") return err;

  if (err instanceof Error && err.message && err.message !== "[object Object]") {
    return err.message;
  }

  const candidate = err.detail ?? err.error ?? err.message ?? err;
  if (typeof candidate === "string" && candidate !== "[object Object]") {
    return candidate;
  }

  if (Array.isArray(candidate)) {
    return candidate
      .map((item) => {
        if (typeof item === "string") return item;
        const loc = Array.isArray(item?.loc) ? item.loc.join(".") : "";
        const msg = item?.msg || item?.message || formatError(item);
        return loc ? `${loc}: ${msg}` : msg;
      })
      .join("; ");
  }

  try {
    const serialized = JSON.stringify(candidate);
    return serialized && serialized !== "{}" ? serialized : "Request failed";
  } catch {
    return "Request failed";
  }
}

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
  attachBtn: $("attachBtn") || $("plusBtn") || $("uploadBtn"),
  fileInput: $("fileInput"),
  chips: $("activeChips") || $("chips"),

  toolsBtn: $("toolsBtn"),
  toolsMenu: $("toolsMenu"),
  menuUploadBtn: $("menuUploadBtn"),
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
};

const state = {
  mode: "login", // "login" | "register"
  uiMode: "chat", // "chat" | "task"
  token: localStorage.getItem(STORAGE_KEYS.token) || "",
  user: JSON.parse(localStorage.getItem(STORAGE_KEYS.user) || "null"),
  sessions: loadSessions(),
  activeSessionId: localStorage.getItem(STORAGE_KEYS.activeId) || "",
  attachments: [], // [{ name, mime_type, size, data_base64 }]
  busy: false,
  voicePrefs: loadVoicePrefs(),
  recognition: null,
  liveActive: false,
};

function loadSessions() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEYS.sessions) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function saveSessions() {
  try {
    localStorage.setItem(STORAGE_KEYS.sessions, JSON.stringify(state.sessions));
    localStorage.setItem(STORAGE_KEYS.activeId, state.activeSessionId || "");
  } catch {
    setStatus("Storage full; recent changes may not persist.");
  }
}

function loadVoicePrefs() {
  try {
    return {
      autoSpeak: true,
      lang: "en-US",
      rate: 1.0,
      ...(JSON.parse(localStorage.getItem(STORAGE_KEYS.voicePrefs) || "{}") || {}),
    };
  } catch {
    return { autoSpeak: true, lang: "en-US", rate: 1.0 };
  }
}

function saveVoicePrefs(patch) {
  state.voicePrefs = { ...state.voicePrefs, ...patch };
  try {
    localStorage.setItem(STORAGE_KEYS.voicePrefs, JSON.stringify(state.voicePrefs));
  } catch {
    // ignore storage quota errors
  }
}

function getActiveSession() {
  let s = state.sessions.find((x) => x.id === state.activeSessionId);
  if (!s && state.sessions.length) s = state.sessions[0];
  if (!s) {
    s = {
      id: `s_${Date.now()}`,
      title: "New chat",
      updatedAt: new Date().toISOString(),
      messages: [],
    };
    state.sessions.unshift(s);
  }
  state.activeSessionId = s.id;
  return s;
}

function setStatus(msg) {
  if (dom.status) dom.status.textContent = msg || "Ready.";
}

function setAuthError(msg) {
  if (dom.authError) dom.authError.textContent = msg || "";
}

function setServerStatus(msg) {
  if (dom.serverStatus) dom.serverStatus.textContent = msg || "";
}

function setAuthMode(nextMode) {
  state.mode = nextMode === "register" ? "register" : "login";
  dom.authTabLogin?.classList.toggle("active", state.mode === "login");
  dom.authTabRegister?.classList.toggle("active", state.mode === "register");
  if (dom.authSubmitBtn) {
    dom.authSubmitBtn.textContent = state.mode === "register" ? "Register" : "Login";
  }
  setAuthError("");
}

function setUiMode(nextMode) {
  state.uiMode = nextMode === "task" ? "task" : "chat";
  dom.modeChatBtn?.classList.toggle("active", state.uiMode === "chat");
  dom.modeTaskBtn?.classList.toggle("active", state.uiMode === "task");
  if (dom.promptInput) {
    dom.promptInput.placeholder =
      state.uiMode === "task"
        ? "Describe a structured task, checklist, or export..."
        : "Ask Gezehegn AI anything...";
  }
}

function isAdminUser(user) {
  if (!user) return false;
  return (
    user.role === "admin" ||
    user.is_admin === true ||
    user.admin === true ||
    (Array.isArray(user.roles) && user.roles.includes("admin"))
  );
}

function syncVisibility() {
  const authed = Boolean(state.token);
  dom.authGate?.classList.toggle("hidden", authed);
  dom.appShell?.classList.toggle("hidden", !authed);

  if (dom.userChip) {
    dom.userChip.textContent = state.user?.email || (authed ? "Signed in" : "");
  }
  if (dom.adminBtn) {
    dom.adminBtn.classList.toggle("hidden", !isAdminUser(state.user));
  }
}

async function apiFetch(path, { method = "GET", body = null, auth = true } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (auth && state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);

  try {
    const res = await fetch(`${DEFAULT_BASE.replace(/\/+$/, "")}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : null,
      signal: controller.signal,
    });
    const rawText = await res.text().catch(() => "");
    let data = {};
    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        data = { detail: rawText };
      }
    }

    if (!res.ok) {
      const msg = formatError(data) || `Request failed (${res.status})`;
      throw new Error(msg);
    }
    return data;
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new Error("Server timed out (Render may still be waking up). Try again.");
    }
    throw new Error(formatError(err));
  } finally {
    clearTimeout(timer);
  }
}

async function syncCurrentUser() {
  if (!state.token) return;
  try {
    const me = await apiFetch("/auth/me");
    if (me && typeof me === "object") {
      state.user = { ...(state.user || {}), ...(me.user || me) };
      localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(state.user));
      syncVisibility();
    }
  } catch {
    // Ignore if /auth/me is not present on backend
  }
}

async function checkServerHealth() {
  setServerStatus("Checking server status...");
  try {
    const res = await fetch(`${DEFAULT_BASE.replace(/\/+$/, "")}/health`, {
      method: "GET",
    });
    setServerStatus(res.ok ? "Server online" : `Server status: ${res.status}`);
  } catch {
    setServerStatus("Server waking or unreachable");
  }
}

async function handleAuthSubmit(e) {
  if (e) e.preventDefault();
  setAuthError("");

  const email = dom.authEmail?.value?.trim() || "";
  const password = dom.authPassword?.value || "";

  if (!email || !password) {
    setAuthError("Please enter both email and password.");
    return;
  }

  if (dom.authSubmitBtn) dom.authSubmitBtn.disabled = true;
  try {
    const endpoint = state.mode === "register" ? "/auth/register" : "/auth/login";
    const data = await apiFetch(endpoint, {
      method: "POST",
      body: { email, password },
      auth: false,
    });

    const token = data.access_token || data.token || "";
    if (!token) {
      throw new Error("No token returned by server.");
    }

    state.token = token;
    state.user = data.user || { email };
    localStorage.setItem(STORAGE_KEYS.token, state.token);
    localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(state.user));

    await syncCurrentUser();
    syncVisibility();
    renderSessions();
    renderChat();
  } catch (err) {
    setAuthError(formatError(err) || "Authentication failed.");
  } finally {
    if (dom.authSubmitBtn) dom.authSubmitBtn.disabled = false;
  }
}

function signOut() {
  stopSpeaking();
  stopLiveVoice();
  state.token = "";
  state.user = null;
  localStorage.removeItem(STORAGE_KEYS.token);
  localStorage.removeItem(STORAGE_KEYS.user);
  dom.adminPanel?.classList.add("hidden");
  syncVisibility();
}

function createNewSession() {
  const s = {
    id: `s_${Date.now()}`,
    title: "New chat",
    updatedAt: new Date().toISOString(),
    messages: [],
  };
  state.sessions.unshift(s);
  state.activeSessionId = s.id;
  saveSessions();
  renderSessions();
  renderChat();
  closeDrawer();
  setStatus("Ready.");
}

function renderSessions() {
  if (!dom.sessionList) return;
  const q = (dom.sessionSearch?.value || "").trim().toLowerCase();
  const list = state.sessions.filter((s) =>
    !q ? true : (s.title || "").toLowerCase().includes(q)
  );

  dom.sessionList.innerHTML = "";
  for (const s of list) {
    const row = document.createElement("div");
    row.className = `hist-item${s.id === state.activeSessionId ? " active" : ""}`;

    const main = document.createElement("div");
    main.className = "hist-main";
    main.innerHTML = `<div class="hist-title">${escapeHtml(s.title || "Chat")}</div>
      <div class="hist-date">${new Date(s.updatedAt || Date.now()).toLocaleString()}</div>`;
    main.addEventListener("click", () => {
      state.activeSessionId = s.id;
      saveSessions();
      renderSessions();
      renderChat();
      closeDrawer();
    });

    const del = document.createElement("button");
    del.className = "hist-del";
    del.type = "button";
    del.textContent = "✕";
    del.title = "Delete chat";
    del.addEventListener("click", (ev) => {
      ev.stopPropagation();
      state.sessions = state.sessions.filter((x) => x.id !== s.id);
      if (state.activeSessionId === s.id) {
        state.activeSessionId = state.sessions[0]?.id || "";
      }
      saveSessions();
      renderSessions();
      renderChat();
    });

    row.append(main, del);
    dom.sessionList.appendChild(row);
  }
}

function renderChat() {
  if (!dom.chatScroll) return;
  const session = getActiveSession();
  const q = (dom.chatSearch?.value || "").trim().toLowerCase();
  const messages = q
    ? session.messages.filter((m) => (m.content || "").toLowerCase().includes(q))
    : session.messages;

  const hasMsgs = messages.length > 0;
  dom.welcome?.classList.toggle("hidden", hasMsgs);

  dom.chatScroll.innerHTML = "";
  if (!hasMsgs && dom.welcome) {
    dom.chatScroll.appendChild(dom.welcome);
    return;
  }

  for (const m of messages) {
    const bubble = document.createElement("div");
    bubble.className = `msg ${m.role === "user" ? "user" : "bot"}`;

    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = m.role === "user" ? "You" : "Gezehegn AI";

    const body = document.createElement("div");
    body.className = "body";
    body.textContent = m.content || "";

    bubble.append(meta, body);
    dom.chatScroll.appendChild(bubble);
  }
  dom.chatScroll.scrollTop = dom.chatScroll.scrollHeight;
}

function renderChips() {
  if (!dom.chips) return;
  dom.chips.innerHTML = "";
  state.attachments.forEach((file, idx) => {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.innerHTML = `${escapeHtml(file.name)} <button type="button" aria-label="Remove">×</button>`;
    chip.querySelector("button")?.addEventListener("click", () => {
      state.attachments.splice(idx, 1);
      renderChips();
    });
    dom.chips.appendChild(chip);
  });
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

async function handleFileSelection(files) {
  for (const file of files) {
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setStatus(`Skipped ${file.name} (over 2 MB limit).`);
      continue;
    }
    let dataUrl = "";
    try {
      dataUrl = await fileToDataUrl(file);
    } catch {
      setStatus(`Could not read ${file.name}.`);
      continue;
    }
    const base64Part = dataUrl.includes(",") ? dataUrl.split(",")[1] : "";
    if (!base64Part) {
      setStatus(`Could not encode ${file.name}.`);
      continue;
    }
    state.attachments.push({
      name: file.name,
      mime_type: file.type || "application/octet-stream",
      size: file.size || 0,
      data_base64: base64Part,
    });
  }
  renderChips();
}

async function sendMessage() {
  if (state.busy) return;
  const text = (dom.promptInput?.value || "").trim();
  if (!text && !state.attachments.length) return;

  const session = getActiveSession();
  if (!session.messages.length && text) {
    session.title = text.slice(0, 48);
  }

  const attachmentNames = state.attachments.map((f) => f.name);
  const label = attachmentNames.length
    ? `${text || "[Attachment]"} (${attachmentNames.join(", ")})`
    : text;

  session.messages.push({ role: "user", content: label });
  const assistantMsg = { role: "assistant", content: "Thinking..." };
  session.messages.push(assistantMsg);
  session.updatedAt = new Date().toISOString();
  saveSessions();

  if (dom.promptInput) dom.promptInput.value = "";
  const filesToSend = state.attachments
    .filter((f) => Boolean(f.data_base64))
    .map((f) => ({
      name: f.name,
      mime_type: f.mime_type || "application/octet-stream",
      size: f.size || 0,
      data_base64: f.data_base64,
    }));
  state.attachments = [];
  renderChips();
  renderSessions();
  renderChat();

  state.busy = true;
  if (dom.sendBtn) dom.sendBtn.disabled = true;
  setStatus("Thinking...");

  try {
    const data = await apiFetch("/chat", {
      method: "POST",
      body: {
        prompt: text || `Analyze attached file(s): ${attachmentNames.join(", ")}`,
        model: "gemini-3.5-flash-lite",
        max_output_tokens: 4096,
        save_file: false,
        personal_mode: Boolean(dom.personalToggle?.checked),
        mode: dom.aiMode?.value || "general",
        output_format: state.uiMode === "task" ? "task" : "text",
        skill_instruction: "",
        attachments: filesToSend,
        sources: [],
      },
    });
    const reply = data.reply || data.response || data.answer;
    assistantMsg.content =
      typeof reply === "string" ? reply : formatError(reply || data);
    setStatus("Ready.");
  } catch (err) {
    assistantMsg.content = `Error: ${formatError(err)}`;
    setStatus("Error.");
  } finally {
    state.busy = false;
    if (dom.sendBtn) dom.sendBtn.disabled = false;
    session.updatedAt = new Date().toISOString();
    saveSessions();
    renderChat();
    if (state.voicePrefs.autoSpeak && assistantMsg.content) {
      speakText(assistantMsg.content);
    }
  }
}

function openDrawer() {
  dom.drawer?.classList.add("open");
  dom.backdrop?.classList.remove("hidden");
}

function closeDrawer() {
  dom.drawer?.classList.remove("open");
  dom.backdrop?.classList.add("hidden");
}

function exportSession(format) {
  const session = getActiveSession();
  const baseName = (session.title || "chat").replace(/[^\w-]+/g, "_");
  let content = "";
  let mime = "text/plain;charset=utf-8";

  if (format === "json") {
    content = JSON.stringify(session, null, 2);
    mime = "application/json";
  } else if (format === "md") {
    content = session.messages
      .map((m) => `### ${m.role === "user" ? "You" : "Gezehegn AI"}\n\n${m.content}`)
      .join("\n\n---\n\n");
    mime = "text/markdown;charset=utf-8";
  } else if (format === "csv") {
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    content = [
      "role,content",
      ...session.messages.map((m) => `${esc(m.role)},${esc(m.content)}`),
    ].join("\n");
    mime = "text/csv;charset=utf-8";
  } else {
    content = session.messages.map((m) => `${m.role}: ${m.content}`).join("\n\n");
  }

  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${baseName}.${format}`;
  a.click();
  URL.revokeObjectURL(url);
}

function speakText(text) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = state.voicePrefs.lang || "en-US";
  utter.rate = Number(state.voicePrefs.rate) || 1.0;
  window.speechSynthesis.speak(utter);
}

function stopSpeaking() {
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

function stopLiveVoice() {
  state.liveActive = false;
  try {
    state.recognition?.stop();
  } catch {
    // ignore
  }
  if (dom.liveToggleBtn) {
    dom.liveToggleBtn.textContent = "Live: Off";
    dom.liveToggleBtn.setAttribute("aria-pressed", "false");
  }
  if (dom.voiceStatus) dom.voiceStatus.textContent = "Voice: idle";
}

function toggleLiveVoice() {
  if (state.liveActive) {
    stopLiveVoice();
    return;
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    if (dom.voiceStatus) dom.voiceStatus.textContent = "Voice: unsupported browser";
    return;
  }
  const rec = new SR();
  rec.lang = state.voicePrefs.lang || "en-US";
  rec.interimResults = false;
  rec.onresult = (ev) => {
    const transcript = ev.results?.[0]?.[0]?.transcript || "";
    if (transcript && dom.promptInput) {
      dom.promptInput.value = transcript;
      sendMessage();
    }
  };
  rec.onend = () => stopLiveVoice();
  rec.onerror = () => stopLiveVoice();
  state.recognition = rec;
  state.liveActive = true;
  if (dom.liveToggleBtn) {
    dom.liveToggleBtn.textContent = "Live: On";
    dom.liveToggleBtn.setAttribute("aria-pressed", "true");
  }
  if (dom.voiceStatus) dom.voiceStatus.textContent = "Voice: listening...";
  rec.start();
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function bindEvents() {
  dom.authTabLogin?.addEventListener("click", () => setAuthMode("login"));
  dom.authTabRegister?.addEventListener("click", () => setAuthMode("register"));

  if (dom.authForm) {
    dom.authForm.addEventListener("submit", handleAuthSubmit);
  } else {
    dom.authSubmitBtn?.addEventListener("click", handleAuthSubmit);
  }

  dom.signOutBtn?.addEventListener("click", signOut);

  dom.modeChatBtn?.addEventListener("click", () => setUiMode("chat"));
  dom.modeTaskBtn?.addEventListener("click", () => setUiMode("task"));
  dom.statusActionBtn?.addEventListener("click", createNewSession);

  dom.adminBtn?.addEventListener("click", async () => {
    dom.adminPanel?.classList.toggle("hidden");
    if (!dom.adminPanel?.classList.contains("hidden")) {
      await refreshAdminUsers();
    }
  });
  dom.refreshUsersBtn?.addEventListener("click", refreshAdminUsers);

  dom.menuBtn?.addEventListener("click", openDrawer);
  dom.closeDrawerBtn?.addEventListener("click", closeDrawer);
  dom.backdrop?.addEventListener("click", () => {
    closeDrawer();
    dom.toolsMenu?.classList.add("hidden");
    dom.voicePopover?.classList.add("hidden");
  });

  document.addEventListener("click", (e) => {
    const target = e.target;
    if (
      dom.toolsMenu &&
      !dom.toolsMenu.contains(target) &&
      !dom.toolsBtn?.contains(target)
    ) {
      dom.toolsMenu.classList.add("hidden");
    }
    if (
      dom.voicePopover &&
      !dom.voicePopover.contains(target) &&
      !dom.voiceMenuBtn?.contains(target)
    ) {
      dom.voicePopover.classList.add("hidden");
      dom.voiceMenuBtn?.setAttribute("aria-expanded", "false");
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

  dom.expPdf?.addEventListener("click", () => window.print());
  dom.expTxt?.addEventListener("click", () => exportSession("txt"));
  dom.exportMdBtn?.addEventListener("click", () => exportSession("md"));
  dom.exportJsonBtn?.addEventListener("click", () => exportSession("json"));
  dom.expCsv?.addEventListener("click", () => exportSession("csv"));

  dom.sendBtn?.addEventListener("click", sendMessage);
  dom.promptInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  dom.attachBtn?.addEventListener("click", () => dom.fileInput?.click());
  dom.fileInput?.addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    await handleFileSelection(files);
    e.target.value = "";
  });

  dom.toolsBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    dom.toolsMenu?.classList.toggle("hidden");
  });
  dom.menuUploadBtn?.addEventListener("click", () => {
    dom.toolsMenu?.classList.add("hidden");
    dom.fileInput?.click();
  });

  dom.micBtn?.addEventListener("click", toggleLiveVoice);
  dom.voiceMenuBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    const isHidden = dom.voicePopover?.classList.toggle("hidden");
    dom.voiceMenuBtn?.setAttribute("aria-expanded", String(!isHidden));
  });

  dom.liveToggleBtn?.addEventListener("click", toggleLiveVoice);
  dom.stopVoiceBtn?.addEventListener("click", () => {
    stopSpeaking();
    stopLiveVoice();
  });

  if (dom.autoSpeakToggle) {
    dom.autoSpeakToggle.checked = Boolean(state.voicePrefs.autoSpeak);
    dom.autoSpeakToggle.addEventListener("change", () =>
      saveVoicePrefs({ autoSpeak: dom.autoSpeakToggle.checked })
    );
  }
  if (dom.voiceLangSelect) {
    dom.voiceLangSelect.value = state.voicePrefs.lang || "en-US";
    dom.voiceLangSelect.addEventListener("change", () =>
      saveVoicePrefs({ lang: dom.voiceLangSelect.value })
    );
  }
  if (dom.voiceRateInput) {
    dom.voiceRateInput.value = String(state.voicePrefs.rate || 1.0);
    dom.voiceRateInput.addEventListener("change", () =>
      saveVoicePrefs({ rate: Number(dom.voiceRateInput.value) || 1.0 })
    );
  }
}

async function refreshAdminUsers() {
  if (!dom.adminUsersBody) return;
  try {
    const data = await apiFetch("/admin/users");
    const users = Array.isArray(data) ? data : data.users || [];
    dom.adminUsersBody.innerHTML = users
      .map(
        (u) => `<tr data-user-id="${escapeHtml(u.id ?? "")}">
          <td>${escapeHtml(u.id ?? "")}</td>
          <td>${escapeHtml(u.email ?? "")}</td>
          <td><input class="adm-role" type="text" value="${escapeHtml(u.role ?? "")}" /></td>
          <td><input class="adm-active" type="checkbox" ${u.is_active ?? u.active ? "checked" : ""} /></td>
          <td><input class="adm-img" type="checkbox" ${u.can_image ? "checked" : ""} /></td>
          <td><input class="adm-chat-lim" type="number" value="${escapeHtml(u.chat_per_day ?? "")}" /></td>
          <td><input class="adm-img-lim" type="number" value="${escapeHtml(u.img_per_day ?? "")}" /></td>
          <td><button type="button" class="pill-btn adm-save">Save</button></td>
        </tr>`
      )
      .join("");

    dom.adminUsersBody.querySelectorAll(".adm-save").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const tr = btn.closest("tr");
        const userId = tr?.dataset.userId;
        if (!userId) return;
        btn.disabled = true;
        try {
          await apiFetch(`/admin/users/${encodeURIComponent(userId)}`, {
            method: "PATCH",
            body: {
              role: tr.querySelector(".adm-role")?.value?.trim() || "user",
              is_active: Boolean(tr.querySelector(".adm-active")?.checked),
              can_image: Boolean(tr.querySelector(".adm-img")?.checked),
              chat_per_day: Number(tr.querySelector(".adm-chat-lim")?.value) || 0,
              img_per_day: Number(tr.querySelector(".adm-img-lim")?.value) || 0,
            },
          });
          setStatus(`Saved user ${userId}.`);
        } catch (err) {
          setStatus(`Save failed: ${formatError(err)}`);
        } finally {
          btn.disabled = false;
        }
      });
    });
  } catch (err) {
    dom.adminUsersBody.innerHTML = `<tr><td colspan="8">${escapeHtml(formatError(err) || "Failed to load users")}</td></tr>`;
  }
}

setAuthMode("login");
setUiMode("chat");
syncVisibility();
bindEvents();
renderSessions();
renderChat();
checkServerHealth();
syncCurrentUser();
