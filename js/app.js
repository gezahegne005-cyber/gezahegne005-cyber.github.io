/* js/app.js — Gezehegn AI Frontend (All-in-One: Exact index.html IDs, Auth, Admin, Streaming, Media, Books, Duplex /live WS, Icon Actions + Overflow Menu, Notes Modal, Fresh Chat on Entry, Auto-Resize Prompt, Removable File/Source/Image Chips, Camera Capture, Clipboard Image Paste, Retry/Error States, Unlimited Quota Badge for Admin) */
(() => {
  "use strict";

  const DEFAULT_BACKEND_URL = "https://gezehegn-ai-backend-1.onrender.com";
  const DEFAULT_MODEL = "gemini-3.5-flash-lite";
  const HEALTH_TIMEOUT_MS = 75000;
  const AUTH_TIMEOUT_MS = 75000;
  const PROMPT_MAX_HEIGHT = 220;
  const STORAGE_KEYS = {
    backendUrl: "geze_backend_url",
    token: "geze_auth_token",
    user: "geze_auth_user",
    sessions: "geze_sessions_v1",
    activeSessionId: "geze_active_session_v1",
    files: "geze_uploaded_files_v1",
    settings: "geze_settings_v1",
    notes: "geze_notes_v1",
  };

  function normalizeModelId(model) {
    const raw = String(model || "").trim().replace(/^models\//i, "");
    if (!raw || raw === "gemini-2.5-flash-lite" || raw === "gemini-2.5-flash") {
      return DEFAULT_MODEL;
    }
    return raw;
  }

  function safeJsonParse(raw, fallback) {
    if (!raw) return fallback;
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  const savedSettings = safeJsonParse(localStorage.getItem(STORAGE_KEYS.settings), {});

  const state = {
    backendUrl: (localStorage.getItem(STORAGE_KEYS.backendUrl) || DEFAULT_BACKEND_URL).replace(/\/+$/, ""),
    token: localStorage.getItem(STORAGE_KEYS.token) || "",
    user: safeJsonParse(localStorage.getItem(STORAGE_KEYS.user), null),
    sessions: safeJsonParse(localStorage.getItem(STORAGE_KEYS.sessions), []),
    activeSessionId: localStorage.getItem(STORAGE_KEYS.activeSessionId) || "",
    uploadedFiles: safeJsonParse(localStorage.getItem(STORAGE_KEYS.files), []),
    imageAttachments: [],
    notes: safeJsonParse(localStorage.getItem(STORAGE_KEYS.notes), []),
    sources: [],
    settings: Object.assign(
      {
        model: DEFAULT_MODEL,
        mode: "general",
        outputFormat: "",
        personalMode: false,
        webSearch: false,
        saveFile: true,
        autoSpeak: true,
        voiceReply: true,
        voiceLang: "en-US",
        voiceRate: 1.0,
      },
      savedSettings,
      { model: normalizeModelId(savedSettings.model) }
    ),
    authMode: "login",
    isStreaming: false,
    isVideoPolling: false,
    abortController: null,
    lastFailedAction: null,
    // Duplex /live WebSocket + PCM16 audio state
    liveWs: null,
    liveActive: false,
    liveReady: false,
    audioCtxIn: null,
    audioCtxOut: null,
    micStream: null,
    micProcessor: null,
    micSource: null,
    playbackQueue: [],
    isPlayingAudio: false,
    currentAudioSource: null,
    recognition: null,
    pingTimer: null,
    // Camera modal state
    webcamStream: null,
  };

  const els = {};

  function $(id) {
    return document.getElementById(id);
  }

  function isAdminUser() {
    return Boolean(
      state.token &&
        state.user &&
        String(state.user.role || "").trim().toLowerCase() === "admin"
    );
  }

  function cacheElements() {
    const ids = [
      "toastContainer",
      "authGate",
      "authForm",
      "tabLogin",
      "tabRegister",
      "backendUrlInput",
      "authEmail",
      "authPassword",
      "authSubmitBtn",
      "authError",
      "backendHint",
      "appShell",
      "drawerBackdrop",
      "sidebar",
      "newChatBtn",
      "closeDrawerBtn",
      "historySearch",
      "searchBox",
      "sessionList",
      "exportMdBtn",
      "expTxt",
      "expCsv",
      "exportJsonBtn",
      "expPdf",
      "clearBtn",
      "toggleSidebarBtn",
      "modelSelect",
      "userBadge",
      "quotaBadge",
      "toggleNotesBtn",
      "toggleSourcesBtn",
      "adminToggleBtn",
      "logoutAllBtn",
      "logoutBtn",
      "adminPanel",
      "refreshUsersBtn",
      "adminUsersBody",
      "chatScroll",
      "welcome",
      "sourcesPanel",
      "closeSourcesBtn",
      "sourcesPanelBody",
      "notesModal",
      "refreshNotesBtn",
      "closeNotesBtn",
      "notesSearchInput",
      "notesList",
      "status",
      "statusActionBtn",
      "activeChips",
      "liveVoiceBar",
      "liveToggleBtn",
      "stopVoiceBtn",
      "liveStatus",
      "voiceMenuBtn",
      "voicePopover",
      "autoSpeakToggle",
      "voiceReplyToggle",
      "outputFormatSelect",
      "voiceLangSelect",
      "voiceRateInput",
      "toolsMenu",
      "menuScreenBtn",
      "menuUploadBtn",
      "menuSourceBtn",
      "menuImageBtn",
      "menuVideoBtn",
      "menuMusicBtn",
      "webSearchToggle",
      "personalToggle",
      "menuSkillsBtn",
      "skillsSubmenu",
      "fileInput",
      "cameraInput",
      "cameraBtn",
      "webcamModal",
      "webcamVideo",
      "webcamCanvas",
      "webcamCaptureBtn",
      "webcamCancelBtn",
      "promptInput",
      "toolsBtn",
      "micBtn",
      "aiMode",
      "stopBtn",
      "sendBtn",
    ];
    for (const id of ids) {
      els[id] = $(id);
    }
  }

  function notify(message, type = "info") {
    console[type === "error" ? "error" : "log"](`[Gezehegn AI] ${message}`);
    if (!els.toastContainer) return;
    const div = document.createElement("div");
    div.className = `toast toast-${type}`;
    div.textContent = message;
    els.toastContainer.appendChild(div);
    setTimeout(() => div.remove(), 4500);
  }

  function saveState() {
    state.settings.model = normalizeModelId(state.settings.model);
    localStorage.setItem(STORAGE_KEYS.backendUrl, state.backendUrl);
    if (state.token) localStorage.setItem(STORAGE_KEYS.token, state.token);
    else localStorage.removeItem(STORAGE_KEYS.token);
    if (state.user) localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(state.user));
    else localStorage.removeItem(STORAGE_KEYS.user);
    localStorage.setItem(STORAGE_KEYS.sessions, JSON.stringify(state.sessions.slice(-120)));
    localStorage.setItem(STORAGE_KEYS.activeSessionId, state.activeSessionId || "");
    localStorage.setItem(STORAGE_KEYS.files, JSON.stringify(state.uploadedFiles.slice(-60)));
    localStorage.setItem(STORAGE_KEYS.notes, JSON.stringify(state.notes.slice(-400)));
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(state.settings));
  }

  function createNewSession(select = true) {
    state.sessions = state.sessions.filter(
      (s) => !(s.title === "New Chat" && (!Array.isArray(s.messages) || s.messages.length === 0))
    );
    const sess = {
      id: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: "New Chat",
      createdAt: new Date().toISOString(),
      messages: [],
    };
    state.sessions.unshift(sess);
    if (select) state.activeSessionId = sess.id;
    saveState();
    return sess;
  }

  function ensureActiveSession() {
    let sess = state.sessions.find((s) => s.id === state.activeSessionId);
    if (!sess) {
      sess = createNewSession(true);
    }
    return sess;
  }

  function getActiveMessages() {
    return ensureActiveSession().messages;
  }

  function wsUrlFromHttp(httpUrl) {
    if (httpUrl.startsWith("https://")) return "wss://" + httpUrl.slice(8);
    if (httpUrl.startsWith("http://")) return "ws://" + httpUrl.slice(7);
    return httpUrl;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function safeSlug(s) {
    return (
      String(s || "gezehegn_ai")
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, "_")
        .slice(0, 40) || "gezehegn_ai"
    );
  }

  function downloadBlob(content, filename, mime) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function setStatus(text) {
    if (els.status) els.status.textContent = text;
  }

  function setErrorState(message, retryLabel = "Retry", retryFn = null) {
    setStatus(message);
    notify(message, "error");
    if (!els.statusActionBtn) return;
    if (typeof retryFn === "function") {
      state.lastFailedAction = { label: retryLabel, fn: retryFn };
      els.statusActionBtn.textContent = retryLabel;
      els.statusActionBtn.disabled = false;
    } else {
      state.lastFailedAction = null;
      els.statusActionBtn.textContent = "New chat";
      els.statusActionBtn.disabled = false;
    }
  }

  function clearErrorState() {
    state.lastFailedAction = null;
    if (els.statusActionBtn) {
      els.statusActionBtn.textContent = "New chat";
      els.statusActionBtn.disabled = false;
    }
  }

  function autoResizePrompt() {
    const el = els.promptInput;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(el.scrollHeight, PROMPT_MAX_HEIGHT);
    el.style.height = `${Math.max(nextHeight, 38)}px`;
    el.style.overflowY = el.scrollHeight > PROMPT_MAX_HEIGHT ? "auto" : "hidden";
  }

  function resetPromptHeight() {
    const el = els.promptInput;
    if (!el) return;
    el.style.height = "";
    el.style.overflowY = "";
  }

  function fetchWithTimeout(url, options = {}, timeoutMs = 30000) {
    const controller = new AbortController();
    const externalSignal = options.signal;
    const onAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) controller.abort();
      else externalSignal.addEventListener("abort", onAbort, { once: true });
    }
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    return fetch(url, Object.assign({}, options, { signal: controller.signal })).finally(() => {
      clearTimeout(timer);
      if (externalSignal) externalSignal.removeEventListener("abort", onAbort);
    });
  }

  async function apiFetch(path, options = {}) {
    const headers = Object.assign({}, options.headers || {});
    if (state.token && !headers.Authorization) {
      headers.Authorization = `Bearer ${state.token}`;
    }
    if (!(options.body instanceof FormData) && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    const resp = await fetchWithTimeout(
      `${state.backendUrl}${path}`,
      Object.assign({}, options, { headers }),
      options.timeoutMs || 120000
    );
    if (resp.status === 401 && path === "/auth/me") {
      handleUnauthorized();
    }
    return resp;
  }

  function handleUnauthorized() {
    state.token = "";
    state.user = null;
    clearErrorState();
    saveState();
    stopWebcam();
    stopLiveSession();
    syncAuthVisibility();
  }

  function syncAuthVisibility() {
    const authed = Boolean(state.token && state.user);
    const isAdmin = isAdminUser();
    if (els.authGate) els.authGate.classList.toggle("hidden", authed);
    if (els.appShell) els.appShell.classList.toggle("hidden", !authed);

    if (!authed) {
      setAuthMode("login");
    }

    if (els.userBadge) {
      els.userBadge.textContent = authed ? `${state.user.email} · ${state.user.role}` : "";
    }
    if (els.quotaBadge) {
      if (authed) {
        if (isAdmin) {
          els.quotaBadge.textContent = "Unlimited";
        } else {
          const u = state.user;
          els.quotaBadge.textContent =
            `Chat ${u.chats_used_today ?? 0}/${u.daily_chat_limit ?? 5000} · ` +
            `Img ${u.images_used_today ?? 0}/${u.daily_image_limit ?? 200} · ` +
            `Mus ${u.music_used_today ?? 0}/${u.daily_music_limit ?? 100} · ` +
            `Vid ${u.videos_used_today ?? 0}/${u.daily_video_limit ?? 50}`;
        }
      } else {
        els.quotaBadge.textContent = "";
      }
    }
    if (els.adminToggleBtn) els.adminToggleBtn.classList.toggle("hidden", !isAdmin);
    if (!isAdmin && els.adminPanel) els.adminPanel.classList.add("hidden");
  }

  async function checkBackendHealth() {
    if (!els.backendHint) return false;
    els.backendHint.textContent = `Waking backend: ${state.backendUrl}...`;
    for (const path of ["/health", "/"]) {
      try {
        const resp = await fetchWithTimeout(`${state.backendUrl}${path}`, { method: "GET" }, HEALTH_TIMEOUT_MS);
        if (resp.status === 404 && path === "/health") continue;
        const data = resp.ok ? await resp.json().catch(() => ({})) : {};
        els.backendHint.textContent = resp.ok
          ? `Connected · Live WS: ${data.live_ws_endpoint || "/live"}`
          : `Reachable (HTTP ${resp.status}) · Ready to sign in`;
        return true;
      } catch {
        // try next path
      }
    }
    els.backendHint.textContent = "Cold-start/check timed out; you can still try Login/Register";
    return false;
  }

  async function refreshMe() {
    if (!state.token) {
      syncAuthVisibility();
      return;
    }
    try {
      const resp = await apiFetch("/auth/me");
      if (!resp.ok) return;
      state.user = await resp.json();
      saveState();
      syncAuthVisibility();
      if (isAdminUser() && els.adminPanel && !els.adminPanel.classList.contains("hidden")) {
        loadAdminUsers();
      }
    } catch {
      // ignore transient errors
    }
  }

  function setAuthMode(mode) {
    state.authMode = mode === "register" ? "register" : "login";
    const isReg = state.authMode === "register";
    els.tabLogin?.classList.toggle("active", !isReg);
    els.tabRegister?.classList.toggle("active", isReg);
    els.tabLogin?.setAttribute("aria-selected", String(!isReg));
    els.tabRegister?.setAttribute("aria-selected", String(isReg));
    if (els.authSubmitBtn) els.authSubmitBtn.textContent = isReg ? "Register" : "Login";
    if (els.authPassword) {
      els.authPassword.setAttribute("autocomplete", isReg ? "new-password" : "current-password");
    }
    if (els.authError) els.authError.textContent = "";
  }

  function formatAuthError(resp, data) {
    if (typeof data?.detail === "string" && data.detail) {
      return `HTTP ${resp.status}: ${data.detail}`;
    }
    if (Array.isArray(data?.detail) && data.detail.length) {
      const first = data.detail[0];
      return `HTTP ${resp.status}: ${first.msg || "Invalid input"}`;
    }
    return `Authentication failed (HTTP ${resp.status}).`;
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    if (els.authError) els.authError.textContent = "";
    state.backendUrl = (els.backendUrlInput?.value || state.backendUrl || DEFAULT_BACKEND_URL)
      .trim()
      .replace(/\/+$/, "");
    saveState();

    const email = (els.authEmail?.value || "").trim().toLowerCase();
    const password = els.authPassword?.value || "";
    const endpoint = state.authMode === "register" ? "/auth/register" : "/auth/login";

    if (!email || password.length < 8) {
      if (els.authError) els.authError.textContent = "Enter a valid email and password (min 8 chars).";
      return;
    }

    if (els.authSubmitBtn) els.authSubmitBtn.disabled = true;
    const prevLabel = els.authSubmitBtn?.textContent || "";
    if (els.authSubmitBtn) els.authSubmitBtn.textContent = "Connecting...";

    try {
      const resp = await fetchWithTimeout(
        `${state.backendUrl}${endpoint}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        },
        AUTH_TIMEOUT_MS
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        if (els.authError) els.authError.textContent = formatAuthError(resp, data);
        return;
      }
      state.token = data.token || data.access_token || "";
      state.user = data.user || null;
      createNewSession(true);
      clearErrorState();
      saveState();
      syncAuthVisibility();
      renderSessionList();
      renderChat();
      renderChips();
      syncNotesFromServer();
      notify(state.authMode === "register" ? "Account registered." : "Signed in.");
      if (isAdminUser()) loadAdminUsers();
    } catch (err) {
      const msg =
        err?.name === "AbortError"
          ? "Request timed out while waking Render. Try again."
          : `Network error: ${err?.message || "Failed to fetch"}`;
      if (els.authError) els.authError.textContent = msg;
    } finally {
      if (els.authSubmitBtn) {
        els.authSubmitBtn.disabled = false;
        els.authSubmitBtn.textContent = prevLabel || (state.authMode === "register" ? "Register" : "Login");
      }
    }
  }

  async function signOut(allDevices = false) {
    let unsupportedRemote = false;
    try {
      if (allDevices && state.token) {
        const resp = await apiFetch("/auth/logout-all", { method: "POST" });
        if (resp.status === 405 || resp.status === 404) {
          unsupportedRemote = true;
        } else if (!resp.ok) {
          const data = await resp.json().catch(() => ({}));
          notify(data.detail || `Logout-all returned HTTP ${resp.status}.`, "error");
        }
      }
    } catch {
      // still clear local session so user is never trapped
    }
    stopWebcam();
    stopLiveSession();
    state.token = "";
    state.user = null;
    clearErrorState();
    saveState();
    syncAuthVisibility();
    if (unsupportedRemote) {
      notify("Remote logout-all isn't enabled on this backend; signed out locally.", "info");
    } else {
      notify(allDevices ? "Signed out of all devices." : "Signed out.");
    }
  }

  // ---------- Sessions & Rendering ----------
  function renderSessionList() {
    if (!els.sessionList) return;
    const q = (els.historySearch?.value || "").trim().toLowerCase();
    els.sessionList.innerHTML = "";

    const filtered = state.sessions.filter((s) => {
      if (!q) return true;
      const hay = `${s.title} ${(s.messages || []).map((m) => m.content).join(" ")}`.toLowerCase();
      return hay.includes(q);
    });

    for (const sess of filtered) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `session-item${sess.id === state.activeSessionId ? " active" : ""}`;
      btn.textContent = sess.title || "New Chat";
      btn.addEventListener("click", () => {
        state.activeSessionId = sess.id;
        saveState();
        renderSessionList();
        renderChat();
        closeDrawer();
      });
      els.sessionList.appendChild(btn);
    }
  }

  function renderRichMarkdown(target, text) {
    if (window.marked && window.DOMPurify) {
      const html = window.marked.parse(text || "");
      target.innerHTML = window.DOMPurify.sanitize(html);
    } else {
      target.innerHTML = `<pre class="msg-text">${escapeHtml(text)}</pre>`;
    }
    if (window.renderMathInElement) {
      try {
        window.renderMathInElement(target, {
          delimiters: [
            { left: "$$", right: "$$", display: true },
            { left: "$", right: "$", display: false },
          ],
          throwOnError: false,
        });
      } catch {
        // ignore KaTeX errors
      }
    }
  }

  // ---------- Notes Helpers ----------
  function normalizeNote(n) {
    return {
      id: String(n.id || `note_${Date.now()}`),
      title: String(n.title || "Untitled Note"),
      content: String(n.content || ""),
      sessionId: String(n.session_id || n.sessionId || ""),
      createdAt: String(n.created_at || n.createdAt || new Date().toISOString()),
    };
  }

  async function syncNotesFromServer() {
    if (!state.token) return;
    try {
      const resp = await apiFetch("/notes");
      if (!resp.ok) return;
      const data = await resp.json().catch(() => ({}));
      const serverNotes = Array.isArray(data.notes) ? data.notes.map(normalizeNote) : [];
      const byId = new Map(serverNotes.map((n) => [n.id, n]));
      for (const localNote of state.notes) {
        if (!byId.has(localNote.id)) byId.set(localNote.id, normalizeNote(localNote));
      }
      state.notes = Array.from(byId.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      saveState();
      renderNotesModal();
    } catch {
      // keep local cache
    }
  }

  async function deleteNote(noteId) {
    state.notes = state.notes.filter((n) => n.id !== noteId);
    saveState();
    renderNotesModal();

    if (state.token) {
      try {
        const resp = await apiFetch(`/notes/${encodeURIComponent(noteId)}`, { method: "DELETE" });
        if (resp.ok) {
          notify("Note deleted.");
          return;
        }
        if (resp.status === 405 || resp.status === 404) {
          notify("Server note delete unsupported; removed locally.", "info");
          return;
        }
      } catch {
        // ignore network error after local removal
      }
    }
    notify("Note removed locally.");
  }

  function renderNotesModal() {
    if (!els.notesList) return;
    const q = (els.notesSearchInput?.value || "").trim().toLowerCase();
    const items = state.notes.filter((n) => {
      if (!q) return true;
      return `${n.title} ${n.content}`.toLowerCase().includes(q);
    });

    if (!items.length) {
      els.notesList.innerHTML = "<p>No saved notes match your view.</p>";
      return;
    }

    els.notesList.innerHTML = "";
    for (const note of items) {
      const card = document.createElement("div");
      card.className = "note-card";
      card.innerHTML = `
        <div class="note-card-head">
          <strong>${escapeHtml(note.title)}</strong>
          <span class="note-card-meta">${escapeHtml(new Date(note.createdAt).toLocaleString())}</span>
        </div>
        <div class="note-card-body">${escapeHtml(note.content)}</div>
        <div class="note-card-actions">
          <button type="button" class="pill-btn note-copy">Copy</button>
          <button type="button" class="pill-btn note-md">MD</button>
          <button type="button" class="pill-btn note-del">Delete</button>
        </div>
      `;
      card.querySelector(".note-copy")?.addEventListener("click", () =>
        exportAsFormat("copy", { title: note.title, reply: note.content })
      );
      card.querySelector(".note-md")?.addEventListener("click", () =>
        exportAsFormat("md", { title: note.title, reply: note.content })
      );
      card.querySelector(".note-del")?.addEventListener("click", () => deleteNote(note.id));
      els.notesList.appendChild(card);
    }
  }

  function openNotesModal() {
    els.notesModal?.classList.remove("hidden");
    els.toggleNotesBtn?.setAttribute("aria-expanded", "true");
    renderNotesModal();
    syncNotesFromServer();
  }

  function closeNotesModal() {
    els.notesModal?.classList.add("hidden");
    els.toggleNotesBtn?.setAttribute("aria-expanded", "false");
  }

  // ---------- Save / Export Helpers ----------
  async function saveAsNote(title, content) {
    const cleanTitle = (title || "Untitled Note").slice(0, 120);
    const entry = {
      id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle,
      content: content || "",
      sessionId: state.activeSessionId || "",
      createdAt: new Date().toISOString(),
    };
    state.notes.unshift(entry);
    saveState();

    if (state.token) {
      try {
        const resp = await apiFetch("/notes", {
          method: "POST",
          body: JSON.stringify({
            title: cleanTitle,
            content: content || "",
            session_id: state.activeSessionId || "",
          }),
        });
        if (resp.ok) {
          const saved = await resp.json();
          entry.id = saved.id || entry.id;
          saveState();
          notify(`Saved to Notes (synced): "${cleanTitle}"`);
          return entry;
        }
      } catch {
        // keep local note
      }
    }
    notify(`Saved to Notes (local): "${cleanTitle}"`);
    return entry;
  }

  async function exportDocx(prompt, reply, title = "Gezehegn AI — Response") {
    const run = () => exportDocx(prompt, reply, title);
    try {
      const resp = await apiFetch("/export/docx", {
        method: "POST",
        body: JSON.stringify({
          prompt,
          reply,
          model: normalizeModelId(state.settings.model),
          timestamp: new Date().toISOString(),
        }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        setErrorState(err.detail || `DOCX export failed (HTTP ${resp.status}).`, "Retry", run);
        return;
      }
      const blob = await resp.blob();
      downloadBlob(
        blob,
        `${safeSlug(title)}.docx`,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      );
      clearErrorState();
      setStatus("Ready.");
    } catch (err) {
      setErrorState(`DOCX error: ${err.message}`, "Retry", run);
    }
  }

  async function exportPdf(prompt, reply, title = "Gezehegn AI — Response") {
    try {
      const resp = await apiFetch("/export/pdf", {
        method: "POST",
        body: JSON.stringify({ prompt, reply, title }),
      });
      if (resp.ok) {
        const blob = await resp.blob();
        downloadBlob(blob, `${safeSlug(title)}.pdf`, "application/pdf");
        return;
      }
    } catch {
      // fallback to print dialog
    }
    window.print();
  }

  async function exportHtml(prompt, reply, title = "Gezehegn AI — Response") {
    try {
      const resp = await apiFetch("/export/html", {
        method: "POST",
        body: JSON.stringify({ prompt, reply, title }),
      });
      if (resp.ok) {
        const blob = await resp.blob();
        downloadBlob(blob, `${safeSlug(title)}.html`, "text/html");
        return;
      }
    } catch {
      // fallback below
    }
    const html = `<!doctype html><meta charset="utf-8"><title>${escapeHtml(title)}</title><pre>${escapeHtml(reply)}</pre>`;
    downloadBlob(html, `${safeSlug(title)}.html`, "text/html");
  }

  function exportAsFormat(format, { prompt = "", reply = "", title = "Gezehegn AI" } = {}) {
    switch (format) {
      case "doc":
      case "docx":
        return exportDocx(prompt || "Prompt", reply || "", title);
      case "pdf":
        return exportPdf(prompt || "Prompt", reply || "", title);
      case "note":
        return saveAsNote(title, reply || prompt);
      case "md":
        return downloadBlob(`# ${title}\n\n${reply}`, `${safeSlug(title)}.md`, "text/markdown");
      case "txt":
        return downloadBlob(reply, `${safeSlug(title)}.txt`, "text/plain");
      case "csv": {
        const esc = (v) => `"${String(v || "").replace(/"/g, '""')}"`;
        return downloadBlob(
          `title,prompt,reply\n${esc(title)},${esc(prompt)},${esc(reply)}`,
          `${safeSlug(title)}.csv`,
          "text/csv"
        );
      }
      case "json":
        return downloadBlob(
          JSON.stringify({ title, prompt, reply, savedAt: new Date().toISOString() }, null, 2),
          `${safeSlug(title)}.json`,
          "application/json"
        );
      case "html":
        return exportHtml(prompt, reply, title);
      case "copy":
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(reply || "").then(
            () => notify("Copied to clipboard."),
            () => notify("Copy failed.", "error")
          );
        }
        return;
      default:
        return notify(`Unknown format: ${format}`, "error");
    }
  }

  function exportSession(format) {
    const sess = ensureActiveSession();
    const msgs = sess.messages || [];
    const combinedReply = msgs.map((m) => `${m.role.toUpperCase()}: ${m.content}`).join("\n\n");
    const firstUser = msgs.find((m) => m.role === "user")?.content || sess.title || "Session";

    if (format === "note") return saveAsNote(sess.title || "Session Note", combinedReply);
    if (format === "docx" || format === "doc") return exportDocx(firstUser, combinedReply, sess.title);
    if (format === "pdf") return exportPdf(firstUser, combinedReply, sess.title);
    if (format === "html") return exportHtml(firstUser, combinedReply, sess.title);
    if (format === "md") {
      const content = `# ${sess.title}\n\n` + msgs.map((m) => `**${m.role}:** ${m.content}`).join("\n\n");
      return downloadBlob(content, `${sess.id}.md`, "text/markdown");
    }
    if (format === "json") {
      return downloadBlob(JSON.stringify(sess, null, 2), `${sess.id}.json`, "application/json");
    }
    if (format === "csv") {
      const content =
        "role,content\n" +
        msgs.map((m) => `"${m.role}","${String(m.content || "").replace(/"/g, '""')}"`).join("\n");
      return downloadBlob(content, `${sess.id}.csv`, "text/csv");
    }
    return downloadBlob(combinedReply, `${sess.id}.txt`, "text/plain");
  }

  function makeIconBtn(title, ariaLabel, svgInner, onClick) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "icon-action";
    btn.title = title;
    btn.setAttribute("aria-label", ariaLabel);
    btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${svgInner}</svg>`;
    btn.addEventListener("click", onClick);
    return btn;
  }

  function buildMessageElement(msg, sessionPrompt = "") {
    const wrap = document.createElement("div");
    wrap.className = `msg msg-${msg.role}`;

    const head = document.createElement("div");
    head.className = "msg-header";
    head.textContent = msg.role === "user" ? "You" : "Gezehegn AI";
    wrap.appendChild(head);

    const body = document.createElement("div");
    body.className = "msg-body";
    renderRichMarkdown(body, msg.content || "");
    wrap.appendChild(body);

    if (msg.mediaUrl && msg.mediaType === "image") {
      const img = document.createElement("img");
      img.src = msg.mediaUrl;
      img.alt = msg.content || "Generated image";
      img.className = "msg-media";
      wrap.appendChild(img);
    } else if (msg.mediaUrl && msg.mediaType === "audio") {
      const audio = document.createElement("audio");
      audio.controls = true;
      audio.src = msg.mediaUrl;
      wrap.appendChild(audio);
    } else if (msg.mediaUrl && msg.mediaType === "video") {
      const vid = document.createElement("video");
      vid.controls = true;
      vid.src = msg.mediaUrl;
      vid.className = "msg-media";
      wrap.appendChild(vid);
    }

    if (msg.role === "assistant") {
      const actions = document.createElement("div");
      actions.className = "msg-actions";

      const likeBtn = makeIconBtn(
        "Good response",
        "Good response",
        '<path d="M7 10v11M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/>',
        () => {
          msg.feedback = msg.feedback === "up" ? null : "up";
          likeBtn.classList.toggle("active", msg.feedback === "up");
          dislikeBtn.classList.remove("active");
          saveState();
        }
      );
      if (msg.feedback === "up") likeBtn.classList.add("active");

      const dislikeBtn = makeIconBtn(
        "Bad response",
        "Bad response",
        '<path d="M17 14V3M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/>',
        () => {
          msg.feedback = msg.feedback === "down" ? null : "down";
          dislikeBtn.classList.toggle("active", msg.feedback === "down");
          likeBtn.classList.remove("active");
          saveState();
        }
      );
      if (msg.feedback === "down") dislikeBtn.classList.add("active");

      const regenBtn = makeIconBtn(
        "Regenerate",
        "Regenerate response",
        '<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>',
        () => {
          if (sessionPrompt) sendChat(sessionPrompt);
          else notify("No prompt available to regenerate.");
        }
      );

      const shareBtn = makeIconBtn(
        "Share",
        "Share response",
        '<path d="M12 3v12"/><path d="m17 8-5-5-5 5"/><path d="M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>',
        async () => {
          const text = msg.content || "";
          if (navigator.share) {
            try {
              await navigator.share({ title: sessionPrompt || "Gezehegn AI", text });
              return;
            } catch {
              // fallback to clipboard
            }
          }
          exportAsFormat("copy", { reply: text });
        }
      );

      const copyBtn = makeIconBtn(
        "Copy",
        "Copy response",
        '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
        () => exportAsFormat("copy", { reply: msg.content || "" })
      );

      const moreWrap = document.createElement("div");
      moreWrap.className = "msg-more-wrap";

      const moreMenu = document.createElement("div");
      moreMenu.className = "msg-more-menu hidden";

      const addMenuItem = (label, onClick, danger = false) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = `msg-more-item${danger ? " danger" : ""}`;
        item.textContent = label;
        item.addEventListener("click", () => {
          moreMenu.classList.add("hidden");
          onClick();
        });
        moreMenu.appendChild(item);
      };

      addMenuItem("Speak", () => speakText(msg.content || ""));
      addMenuItem("Save Note", () => saveAsNote(sessionPrompt || "AI Note", msg.content || ""));

      const sep = document.createElement("hr");
      sep.className = "msg-more-sep";
      moreMenu.appendChild(sep);

      const formats = [
        ["DOCX (.docx)", "docx"],
        ["PDF (.pdf)", "pdf"],
        ["Markdown (.md)", "md"],
        ["Text (.txt)", "txt"],
        ["CSV (.csv)", "csv"],
        ["JSON (.json)", "json"],
        ["HTML (.html)", "html"],
      ];
      for (const [label, fmt] of formats) {
        addMenuItem(label, () =>
          exportAsFormat(fmt, {
            prompt: sessionPrompt || "Prompt",
            reply: msg.content || "",
            title: sessionPrompt || "Gezehegn AI Response",
          })
        );
      }

      const moreBtn = makeIconBtn(
        "More actions",
        "More actions",
        '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
        (e) => {
          e.stopPropagation();
          document.querySelectorAll(".msg-more-menu").forEach((m) => {
            if (m !== moreMenu) m.classList.add("hidden");
          });
          moreMenu.classList.toggle("hidden");
        }
      );

      moreWrap.appendChild(moreBtn);
      moreWrap.appendChild(moreMenu);

      actions.append(likeBtn, dislikeBtn, regenBtn, shareBtn, copyBtn, moreWrap);
      wrap.appendChild(actions);
    }
    return wrap;
  }

  function renderChat() {
    if (!els.chatScroll) return;
    const filter = (els.searchBox?.value || "").trim().toLowerCase();
    const msgs = getActiveMessages();

    if (els.welcome) els.welcome.classList.toggle("hidden", msgs.length > 0);

    const preservedNodes = [];
    if (els.welcome) preservedNodes.push(els.welcome);
    if (els.sourcesPanel) preservedNodes.push(els.sourcesPanel);

    const fragment = document.createDocumentFragment();
    let lastUserPrompt = "";
    for (const m of msgs) {
      if (m.role === "user") lastUserPrompt = m.content || "";
      if (filter && !(m.content || "").toLowerCase().includes(filter)) continue;
      fragment.appendChild(buildMessageElement(m, lastUserPrompt));
    }

    els.chatScroll.replaceChildren(...preservedNodes, fragment);

    requestAnimationFrame(() => {
      els.chatScroll.scrollTop = els.chatScroll.scrollHeight;
    });
  }

  // ---------- Image Attachments (Camera + Clipboard Paste) ----------
  function fileToImageAttachment(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || "");
        const base64 = result.includes(",") ? result.split(",")[1] : result;
        resolve({
          name: file.name || `image_${Date.now()}.png`,
          mime_type: file.type || "image/png",
          data_base64: base64,
        });
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function addImageAttachment(att) {
    if (!att?.data_base64) return;
    state.imageAttachments.push(att);
    renderChips();
    notify(`Attached ${att.name}`);
  }

  function removeImageAttachment(idx) {
    const removed = state.imageAttachments[idx];
    state.imageAttachments.splice(idx, 1);
    renderChips();
    notify(`Removed ${removed?.name || "image"}.`);
  }

  function stopWebcam() {
    if (state.webcamStream) {
      state.webcamStream.getTracks().forEach((t) => t.stop());
      state.webcamStream = null;
    }
    if (els.webcamVideo) els.webcamVideo.srcObject = null;
    els.webcamModal?.classList.add("hidden");
  }

  async function openCameraCapture() {
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (!isMobile && navigator.mediaDevices?.getUserMedia && els.webcamModal && els.webcamVideo) {
      try {
        state.webcamStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
        els.webcamVideo.srcObject = state.webcamStream;
        els.webcamModal.classList.remove("hidden");
        return;
      } catch {
        // fallback to native camera file picker
      }
    }
    els.cameraInput?.click();
  }

  function captureWebcamPhoto() {
    if (!els.webcamVideo || !els.webcamCanvas) return;
    const w = els.webcamVideo.videoWidth || 1280;
    const h = els.webcamVideo.videoHeight || 720;
    els.webcamCanvas.width = w;
    els.webcamCanvas.height = h;
    const ctx = els.webcamCanvas.getContext("2d");
    ctx?.drawImage(els.webcamVideo, 0, 0, w, h);
    const dataUrl = els.webcamCanvas.toDataURL("image/jpeg", 0.9);
    const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
    addImageAttachment({
      name: `camera_${Date.now()}.jpg`,
      mime_type: "image/jpeg",
      data_base64: base64,
    });
    stopWebcam();
  }

  function removeUploadedFile(idx) {
    const removed = state.uploadedFiles[idx];
    state.uploadedFiles.splice(idx, 1);
    saveState();
    renderChips();
    notify(`Removed ${removed?.original_name || "file"}.`);
  }

  function removeSource(idx) {
    state.sources.splice(idx, 1);
    saveState();
    renderChips();
    notify("Removed source.");
  }

  function clearAllAttachments() {
    state.uploadedFiles = [];
    state.imageAttachments = [];
    state.sources = [];
    saveState();
    renderChips();
    notify("Cleared all attached files, images, and sources.");
  }

  function buildChipElement(labelText, ariaLabel, onRemove) {
    const chip = document.createElement("span");
    chip.className = "chip";

    const label = document.createElement("span");
    label.textContent = labelText;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip-remove";
    btn.setAttribute("aria-label", ariaLabel);
    btn.title = ariaLabel;
    btn.textContent = "×";
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      onRemove();
    });

    chip.append(label, btn);
    return chip;
  }

  function renderChips() {
    if (!els.activeChips) return;
    els.activeChips.innerHTML = "";

    state.imageAttachments.forEach((img, idx) => {
      const name = img.name || "image";
      els.activeChips.appendChild(
        buildChipElement(`Image: ${name}`, `Remove ${name}`, () => removeImageAttachment(idx))
      );
    });

    state.uploadedFiles.forEach((f, idx) => {
      const name = f.original_name || f.stored_name || "attachment";
      els.activeChips.appendChild(
        buildChipElement(`File: ${name}`, `Remove ${name}`, () => removeUploadedFile(idx))
      );
    });

    state.sources.forEach((s, idx) => {
      els.activeChips.appendChild(
        buildChipElement(`Source: ${s}`, `Remove source ${s}`, () => removeSource(idx))
      );
    });

    const totalCount =
      state.imageAttachments.length + state.uploadedFiles.length + state.sources.length;
    if (totalCount > 1) {
      const clearChipsBtn = document.createElement("button");
      clearChipsBtn.type = "button";
      clearChipsBtn.className = "pill-btn";
      clearChipsBtn.textContent = "Clear all";
      clearChipsBtn.addEventListener("click", clearAllAttachments);
      els.activeChips.appendChild(clearChipsBtn);
    }

    renderSourcesPanel();
  }

  function renderSourcesPanel() {
    if (!els.sourcesPanelBody) return;
    if (!state.sources.length) {
      els.sourcesPanelBody.innerHTML = "<p>No sources added yet.</p>";
      return;
    }
    els.sourcesPanelBody.innerHTML = state.sources
      .map((s) => `<div class="source-item">${escapeHtml(s)}</div>`)
      .join("");
  }

  function speakText(text) {
    if (!("speechSynthesis" in window) || !text) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.slice(0, 4000));
    utter.lang = state.settings.voiceLang || "en-US";
    utter.rate = Number(state.settings.voiceRate) || 1.0;
    window.speechSynthesis.speak(utter);
  }

  // ---------- Streaming Chat ----------
  function buildChatPayload(prompt, attachments = []) {
    const msgs = getActiveMessages();
    const history = msgs.slice(-30).map((m) => ({ role: m.role, content: m.content || "" }));
    const fileIds = state.uploadedFiles.map((f) => f.stored_name).filter(Boolean);
    const docContext = state.uploadedFiles
      .filter((f) => f.extracted_text)
      .map((f) => `[${f.original_name}]\n${f.extracted_text}`)
      .join("\n\n")
      .slice(0, 50000);

    const model = normalizeModelId(state.settings.model);

    return {
      prompt,
      history,
      document_context: docContext || null,
      file_ids: fileIds,
      attachments,
      client_time: new Date().toISOString(),
      client_local_time: new Date().toLocaleString(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Addis_Ababa",
      model,
      max_output_tokens: 8192,
      save_file: Boolean(state.settings.saveFile),
      personal_mode: Boolean(state.settings.personalMode),
      web_search: Boolean(state.settings.webSearch),
      mode: state.settings.mode,
      output_format: state.settings.outputFormat || null,
      sources: state.sources,
    };
  }

  async function sendChat(rawPrompt, { isRetry = false } = {}) {
    const prompt = (rawPrompt || "").trim();
    if (!prompt || state.isStreaming) return;
    if (!state.token) return syncAuthVisibility();

    const sess = ensureActiveSession();
    if (sess.messages.length === 0) sess.title = prompt.slice(0, 42);

    let userMsg = sess.messages[sess.messages.length - 2];
    let assistantMsg = sess.messages[sess.messages.length - 1];
    let bodyEl = null;

    const attachmentsToSend = isRetry ? [] : state.imageAttachments.slice();

    if (isRetry && userMsg?.role === "user" && assistantMsg?.role === "assistant") {
      assistantMsg.content = "";
      renderChat();
      const bodies = els.chatScroll?.querySelectorAll(".msg-assistant .msg-body");
      bodyEl = bodies?.[bodies.length - 1] || null;
    } else {
      const imgSuffix = attachmentsToSend.length
        ? `\n\n[Attached ${attachmentsToSend.length} image(s): ${attachmentsToSend.map((a) => a.name).join(", ")}]`
        : "";
      userMsg = { role: "user", content: `${prompt}${imgSuffix}` };
      sess.messages.push(userMsg);
      if (els.welcome) els.welcome.classList.add("hidden");
      els.chatScroll?.appendChild(buildMessageElement(userMsg));

      assistantMsg = { role: "assistant", content: "" };
      sess.messages.push(assistantMsg);
      const assistantEl = buildMessageElement(assistantMsg, prompt);
      bodyEl = assistantEl.querySelector(".msg-body");
      els.chatScroll?.appendChild(assistantEl);
      if (els.chatScroll) els.chatScroll.scrollTop = els.chatScroll.scrollHeight;

      if (attachmentsToSend.length) {
        state.imageAttachments = [];
        renderChips();
      }
    }

    clearErrorState();
    state.isStreaming = true;
    state.abortController = new AbortController();
    if (els.sendBtn) els.sendBtn.disabled = true;
    if (els.stopBtn) els.stopBtn.disabled = false;
    setStatus("Streaming...");

    try {
      const resp = await apiFetch("/chat/stream", {
        method: "POST",
        body: JSON.stringify(buildChatPayload(prompt, attachmentsToSend)),
        signal: state.abortController.signal,
      });

      if (!resp.ok || !resp.body) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.detail || `HTTP ${resp.status}`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buf = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const raw = line.slice(6).trim();
          if (!raw || raw === "[DONE]") continue;
          const parsed = safeJsonParse(raw, null);
          if (!parsed) continue;
          if (parsed.error) throw new Error(parsed.error);
          if (Array.isArray(parsed.sources_detail)) {
            for (const s of parsed.sources_detail) {
              const label = s.url || s.title;
              if (label && !state.sources.includes(label)) state.sources.push(label);
            }
            renderChips();
          }
          if (parsed.delta) {
            assistantMsg.content += parsed.delta;
            if (bodyEl) renderRichMarkdown(bodyEl, assistantMsg.content);
            if (els.chatScroll) els.chatScroll.scrollTop = els.chatScroll.scrollHeight;
          }
        }
      }

      renderSessionList();
      saveState();
      refreshMe();
      clearErrorState();
      setStatus("Ready.");
      if (state.settings.autoSpeak && state.settings.voiceReply && assistantMsg.content) {
        speakText(assistantMsg.content);
      }
    } catch (err) {
      if (err.name === "AbortError") {
        setStatus("Stopped.");
      } else {
        assistantMsg.content = `Error: ${err.message}`;
        if (bodyEl) renderRichMarkdown(bodyEl, assistantMsg.content);
        setErrorState(err.message, "Retry", () => sendChat(prompt, { isRetry: true }));
      }
      saveState();
    } finally {
      state.isStreaming = false;
      state.abortController = null;
      if (els.sendBtn) els.sendBtn.disabled = false;
      if (els.stopBtn) els.stopBtn.disabled = true;
    }
  }

  // ---------- Uploads & Media ----------
  async function uploadFiles(files) {
    const list = Array.from(files || []);
    if (!list.length) return;
    const fd = new FormData();
    for (const f of list) fd.append("files", f);
    setStatus("Uploading...");
    const retryUpload = () => uploadFiles(list);
    try {
      const resp = await apiFetch("/upload", { method: "POST", body: fd });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setErrorState(data.detail || `Upload failed (HTTP ${resp.status}).`, "Retry", retryUpload);
        return;
      }
      for (const item of data.uploaded || []) state.uploadedFiles.push(item);
      saveState();
      renderChips();
      clearErrorState();
      notify(`Uploaded ${(data.uploaded || []).length} file(s).`);
      setStatus("Ready.");
    } catch (err) {
      setErrorState(`Upload error: ${err.message}`, "Retry", retryUpload);
    }
  }

  function promptForMedia(label) {
    const existing = (els.promptInput?.value || "").trim();
    if (existing) return existing;
    return (window.prompt(`Enter ${label} prompt:`) || "").trim();
  }

  async function runImageTool(presetPrompt = "") {
    const prompt = (presetPrompt || promptForMedia("image")).trim();
    if (!prompt) return;
    setStatus("Generating image...");
    const retryImage = () => runImageTool(prompt);
    try {
      const resp = await apiFetch("/image", {
        method: "POST",
        body: JSON.stringify({ prompt, model: "black-forest-labs/FLUX.1-schnell" }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setErrorState(data.detail || `Image failed (HTTP ${resp.status}).`, "Retry", retryImage);
        return;
      }
      const sess = ensureActiveSession();
      sess.messages.push({
        role: "assistant",
        content: `Image: ${prompt}`,
        mediaType: "image",
        mediaUrl: data.image_data_url,
      });
      saveState();
      renderChat();
      refreshMe();
      clearErrorState();
      setStatus("Ready.");
    } catch (err) {
      setErrorState(`Image error: ${err.message}`, "Retry", retryImage);
    }
  }

  async function runMusicTool(presetPrompt = "") {
    const prompt = (presetPrompt || promptForMedia("music")).trim();
    if (!prompt) return;
    setStatus("Generating music...");
    const retryMusic = () => runMusicTool(prompt);
    try {
      const resp = await apiFetch("/music", {
        method: "POST",
        body: JSON.stringify({ prompt }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setErrorState(data.detail || `Music failed (HTTP ${resp.status}).`, "Retry", retryMusic);
        return;
      }
      const sess = ensureActiveSession();
      sess.messages.push({
        role: "assistant",
        content: `Music: ${prompt}`,
        mediaType: "audio",
        mediaUrl: `data:${data.mime_type || "audio/mpeg"};base64,${data.audio_base64}`,
      });
      saveState();
      renderChat();
      refreshMe();
      clearErrorState();
      setStatus("Ready.");
    } catch (err) {
      setErrorState(`Music error: ${err.message}`, "Retry", retryMusic);
    }
  }

  async function runVideoTool(presetPrompt = "") {
    if (state.isVideoPolling) return notify("A video job is already running.");
    const prompt = (presetPrompt || promptForMedia("video")).trim();
    if (!prompt) return;
    state.isVideoPolling = true;
    if (els.menuVideoBtn) els.menuVideoBtn.disabled = true;
    setStatus("Starting video job...");
    const retryVideo = () => runVideoTool(prompt);
    try {
      const resp = await apiFetch("/video", {
        method: "POST",
        body: JSON.stringify({ prompt }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setErrorState(data.detail || `Video failed (HTTP ${resp.status}).`, "Retry", retryVideo);
        return;
      }
      const jobId = data.job_id;
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const stResp = await apiFetch(`/video/${jobId}`);
        const st = await stResp.json().catch(() => ({}));
        setStatus(`Video ${st.status || "pending"}...`);
        if (st.status === "completed" && st.video_url) {
          const sess = ensureActiveSession();
          sess.messages.push({
            role: "assistant",
            content: `Video: ${prompt}`,
            mediaType: "video",
            mediaUrl: st.video_url,
          });
          saveState();
          renderChat();
          break;
        }
        if (st.status === "failed") {
          setErrorState(st.error || "Video job failed.", "Retry", retryVideo);
          break;
        }
      }
      refreshMe();
      if (!state.lastFailedAction) setStatus("Ready.");
    } catch (err) {
      setErrorState(`Video error: ${err.message}`, "Retry", retryVideo);
    } finally {
      state.isVideoPolling = false;
      if (els.menuVideoBtn) els.menuVideoBtn.disabled = false;
    }
  }

  async function runBookTool(preset = null) {
    const topic = (preset?.topic || promptForMedia("book topic")).trim();
    if (!topic) return;
    const chapters = preset?.chapters || parseInt(window.prompt("Number of chapters:", "6") || "6", 10) || 6;
    const audience = (preset?.audience || window.prompt("Audience level:", "University") || "University").trim();
    setStatus("Generating book...");
    const retryBook = () => runBookTool({ topic, chapters, audience });
    try {
      notify("Generating book... this can take a minute.");
      const resp = await apiFetch("/book/generate", {
        method: "POST",
        body: JSON.stringify({
          topic,
          chapters,
          audience_level: audience,
          model: normalizeModelId(state.settings.model),
          mode: state.settings.mode,
          include_exercises: true,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setErrorState(data.detail || `Book failed (HTTP ${resp.status}).`, "Retry", retryBook);
        return;
      }
      if (data.docx_base64) {
        const bytes = Uint8Array.from(atob(data.docx_base64), (c) => c.charCodeAt(0));
        downloadBlob(
          bytes,
          data.filename || "book.docx",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        );
      }
      const sess = ensureActiveSession();
      sess.messages.push({
        role: "assistant",
        content: `Generated book: **${data.title}** (${(data.chapters || []).length} chapters).`,
      });
      saveState();
      renderChat();
      refreshMe();
      clearErrorState();
      setStatus("Ready.");
    } catch (err) {
      setErrorState(`Book error: ${err.message}`, "Retry", retryBook);
    }
  }

  // ---------- Admin Panel ----------
  async function loadAdminUsers() {
    if (!els.adminUsersBody || !isAdminUser()) return;
    try {
      const resp = await apiFetch("/admin/users");
      if (!resp.ok) {
        notify(`Admin users failed (HTTP ${resp.status}).`, "error");
        return;
      }
      const data = await resp.json();
      els.adminUsersBody.innerHTML = "";
      for (const u of data.users || []) {
        const tr = document.createElement("tr");
        tr.innerHTML = `
          <td>${u.id}</td>
          <td>${escapeHtml(u.email)}</td>
          <td>${escapeHtml(u.role)}</td>
          <td><input type="checkbox" class="adm-active" ${u.is_active ? "checked" : ""} /></td>
          <td><input type="checkbox" class="adm-img" ${u.can_image ? "checked" : ""} /></td>
          <td><input type="number" class="adm-chat-lim" value="${u.daily_chat_limit}" min="0" style="width:72px" /></td>
          <td><input type="number" class="adm-img-lim" value="${u.daily_image_limit}" min="0" style="width:64px" /></td>
          <td><button type="button" class="pill-btn primary adm-save">Save</button></td>
        `;
        tr.querySelector(".adm-save")?.addEventListener("click", async () => {
          const payload = {
            is_active: tr.querySelector(".adm-active")?.checked,
            can_image: tr.querySelector(".adm-img")?.checked,
            daily_chat_limit: parseInt(tr.querySelector(".adm-chat-lim")?.value || "5000", 10),
            daily_image_limit: parseInt(tr.querySelector(".adm-img-lim")?.value || "200", 10),
          };
          const r = await apiFetch(`/admin/users/${u.id}`, {
            method: "PATCH",
            body: JSON.stringify(payload),
          });
          notify(r.ok ? `Updated user ${u.email}` : `Admin update failed (HTTP ${r.status})`, r.ok ? "info" : "error");
        });
        els.adminUsersBody.appendChild(tr);
      }
    } catch {
      // ignore
    }
  }

  // ---------- Two-Way Duplex /live WebSocket + PCM16 Audio ----------
  function setLiveStatus(text) {
    if (els.liveStatus) els.liveStatus.textContent = text;
    if (els.liveToggleBtn) {
      els.liveToggleBtn.textContent = state.liveActive ? "Live: On" : "Live: Off";
      els.liveToggleBtn.setAttribute("aria-pressed", String(state.liveActive));
      els.liveToggleBtn.classList.toggle("active", state.liveActive);
    }
  }

  function stopPlaybackQueue() {
    state.playbackQueue = [];
    state.isPlayingAudio = false;
    if (state.currentAudioSource) {
      try {
        state.currentAudioSource.stop();
      } catch {
        // ignore
      }
      state.currentAudioSource = null;
    }
  }

  function enqueuePcm16Base64(b64, sampleRate = 24000) {
    if (!b64 || !state.settings.voiceReply) return;
    const raw = atob(b64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    const int16 = new Int16Array(bytes.buffer);
    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) float32[i] = int16[i] / 32768;
    state.playbackQueue.push({ float32, sampleRate });
    if (!state.isPlayingAudio) drainPlaybackQueue();
  }

  function drainPlaybackQueue() {
    if (!state.playbackQueue.length) {
      state.isPlayingAudio = false;
      return;
    }
    state.isPlayingAudio = true;
    const item = state.playbackQueue.shift();
    if (!state.audioCtxOut) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      state.audioCtxOut = new AudioCtx({ sampleRate: item.sampleRate || 24000 });
    }
    if (state.audioCtxOut.state === "suspended") {
      state.audioCtxOut.resume().catch(() => {});
    }
    const buf = state.audioCtxOut.createBuffer(1, item.float32.length, item.sampleRate || 24000);
    buf.copyToChannel(item.float32, 0);
    const src = state.audioCtxOut.createBufferSource();
    src.buffer = buf;
    src.connect(state.audioCtxOut.destination);
    state.currentAudioSource = src;
    src.onended = () => {
      state.currentAudioSource = null;
      drainPlaybackQueue();
    };
    src.start();
  }

  function floatTo16BitPcmBase64(float32) {
    const out = new Int16Array(float32.length);
    for (let i = 0; i < float32.length; i++) {
      const s = Math.max(-1, Math.min(1, float32[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    const bytes = new Uint8Array(out.buffer);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }

  async function startMicPcm16Stream() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    state.audioCtxIn = new AudioCtx({ sampleRate: 16000 });
    state.micStream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, sampleRate: 16000, echoCancellation: true, noiseSuppression: true },
    });
    state.micSource = state.audioCtxIn.createMediaStreamSource(state.micStream);
    state.micProcessor = state.audioCtxIn.createScriptProcessor(4096, 1, 1);
    state.micProcessor.onaudioprocess = (ev) => {
      if (!state.liveWs || state.liveWs.readyState !== WebSocket.OPEN || !state.liveReady) return;
      const ch = ev.inputBuffer.getChannelData(0);

      let energy = 0;
      for (let i = 0; i < ch.length; i += 8) energy += ch[i] * ch[i];
      const rms = Math.sqrt(energy / (ch.length / 8));
      if (rms > 0.045 && state.isPlayingAudio) {
        stopPlaybackQueue();
      }

      const b64 = floatTo16BitPcmBase64(ch);
      state.liveWs.send(JSON.stringify({ type: "audio_pcm", sample_rate: 16000, audio_base64: b64 }));
    };
    state.micSource.connect(state.micProcessor);
    state.micProcessor.connect(state.audioCtxIn.destination);
  }

  function startSpeechRecognitionFallback() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return setLiveStatus("Voice: fallback unavailable");
    const rec = new SR();
    rec.lang = state.settings.voiceLang || "en-US";
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const txt = ev.results[ev.results.length - 1]?.[0]?.transcript?.trim();
      if (txt) sendChat(txt);
    };
    rec.onerror = () => setLiveStatus("Voice: mic error");
    rec.start();
    state.recognition = rec;
    setLiveStatus("Voice: speech fallback");
  }

  async function startLiveSession() {
    if (!state.token || state.liveActive) return;
    state.liveActive = true;
    state.liveReady = false;
    setLiveStatus("Voice: connecting...");

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!state.audioCtxOut) state.audioCtxOut = new AudioCtx({ sampleRate: 24000 });
    if (state.audioCtxOut.state === "suspended") {
      try {
        await state.audioCtxOut.resume();
      } catch {
        // ignore
      }
    }

    const wsUrl = `${wsUrlFromHttp(state.backendUrl)}/live?token=${encodeURIComponent(state.token)}`;
    const ws = new WebSocket(wsUrl, [`bearer.${state.token}`]);
    state.liveWs = ws;

    let liveMsgRef = null;
    let liveBodyEl = null;

    ws.onopen = async () => {
      ws.send(JSON.stringify({ type: "session_start", mode: state.settings.mode }));
      state.pingTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "ping" }));
      }, 25000);
      try {
        await startMicPcm16Stream();
      } catch (err) {
        notify(`Mic error: ${err.message}`, "error");
      }
    };

    ws.onmessage = (ev) => {
      if (ev.data === "pong") return;
      const msg = safeJsonParse(ev.data, null);
      if (!msg) return;

      if (msg.type === "ready") {
        state.liveReady = true;
        setLiveStatus(`Voice: duplex (${msg.model || "live"})`);
      } else if (msg.type === "interrupted") {
        stopPlaybackQueue();
        if (liveMsgRef) liveMsgRef.content = "";
      } else if (msg.type === "audio_delta") {
        enqueuePcm16Base64(msg.audio_base64, msg.sample_rate || 24000);
      } else if (msg.type === "user_transcript" && msg.text) {
        const sess = ensureActiveSession();
        const userMsg = { role: "user", content: msg.text };
        sess.messages.push(userMsg);
        if (els.welcome) els.welcome.classList.add("hidden");
        els.chatScroll?.appendChild(buildMessageElement(userMsg));
        if (els.chatScroll) els.chatScroll.scrollTop = els.chatScroll.scrollHeight;
        saveState();
      } else if (msg.type === "delta" || msg.type === "transcript") {
        const chunk = msg.delta || msg.text || "";
        if (!chunk) return;
        if (!liveMsgRef) {
          const sess = ensureActiveSession();
          liveMsgRef = { role: "assistant", content: "" };
          sess.messages.push(liveMsgRef);
          if (els.welcome) els.welcome.classList.add("hidden");
          const el = buildMessageElement(liveMsgRef);
          liveBodyEl = el.querySelector(".msg-body");
          els.chatScroll?.appendChild(el);
        }
        liveMsgRef.content += chunk;
        if (liveBodyEl) renderRichMarkdown(liveBodyEl, liveMsgRef.content);
        if (els.chatScroll) els.chatScroll.scrollTop = els.chatScroll.scrollHeight;
      } else if (msg.type === "done") {
        if (liveMsgRef && liveMsgRef.content) saveState();
        liveMsgRef = null;
        liveBodyEl = null;
      } else if (msg.type === "error") {
        notify(`Live error: ${msg.detail || "unknown"}`, "error");
      }
    };

    ws.onclose = (ev) => {
      const wasReady = state.liveReady;
      liveMsgRef = null;
      liveBodyEl = null;
      cleanupLiveResources(false);
      if (!wasReady && ev.code !== 1000) startSpeechRecognitionFallback();
    };

    ws.onerror = () => setLiveStatus("Voice: WS error");
  }

  function cleanupLiveResources(closeSocket = true) {
    state.liveActive = false;
    state.liveReady = false;
    if (state.pingTimer) {
      clearInterval(state.pingTimer);
      state.pingTimer = null;
    }
    if (state.recognition) {
      try {
        state.recognition.stop();
      } catch {
        // ignore
      }
      state.recognition = null;
    }
    if (state.micProcessor) {
      try {
        state.micProcessor.disconnect();
      } catch {
        // ignore
      }
      state.micProcessor = null;
    }
    if (state.micSource) {
      try {
        state.micSource.disconnect();
      } catch {
        // ignore
      }
      state.micSource = null;
    }
    if (state.micStream) {
      state.micStream.getTracks().forEach((t) => t.stop());
      state.micStream = null;
    }
    if (state.audioCtxIn) {
      state.audioCtxIn.close().catch(() => {});
      state.audioCtxIn = null;
    }
    stopPlaybackQueue();
    if (closeSocket && state.liveWs) {
      try {
        state.liveWs.close(1000);
      } catch {
        // ignore
      }
    }
    state.liveWs = null;
    setLiveStatus("Voice: idle");
  }

  function stopLiveSession() {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    cleanupLiveResources(true);
  }

  function openDrawer() {
    els.sidebar?.classList.add("open");
    els.drawerBackdrop?.classList.remove("hidden");
  }

  function closeDrawer() {
    els.sidebar?.classList.remove("open");
    els.drawerBackdrop?.classList.add("hidden");
  }

  // ---------- Event Binding ----------
  function bindEvents() {
    if (els.backendUrlInput) {
      els.backendUrlInput.value = state.backendUrl;
      els.backendUrlInput.addEventListener("change", () => {
        state.backendUrl = (els.backendUrlInput.value || DEFAULT_BACKEND_URL).trim().replace(/\/+$/, "");
        saveState();
        checkBackendHealth();
      });
    }

    els.tabLogin?.addEventListener("click", () => setAuthMode("login"));
    els.tabRegister?.addEventListener("click", () => setAuthMode("register"));
    els.authForm?.addEventListener("submit", handleAuthSubmit);
    els.logoutBtn?.addEventListener("click", () => signOut(false));
    els.logoutAllBtn?.addEventListener("click", () => signOut(true));

    els.toggleSidebarBtn?.addEventListener("click", openDrawer);
    els.closeDrawerBtn?.addEventListener("click", closeDrawer);
    els.drawerBackdrop?.addEventListener("click", closeDrawer);

    els.newChatBtn?.addEventListener("click", () => {
      createNewSession(true);
      clearErrorState();
      renderSessionList();
      renderChat();
      closeDrawer();
    });

    els.statusActionBtn?.addEventListener("click", () => {
      if (state.lastFailedAction?.fn) {
        const fn = state.lastFailedAction.fn;
        clearErrorState();
        fn();
        return;
      }
      els.newChatBtn?.click();
    });
    els.historySearch?.addEventListener("input", renderSessionList);
    els.searchBox?.addEventListener("input", renderChat);

    els.exportMdBtn?.addEventListener("click", () => exportSession("md"));
    els.expTxt?.addEventListener("click", () => exportSession("txt"));
    els.expCsv?.addEventListener("click", () => exportSession("csv"));
    els.exportJsonBtn?.addEventListener("click", () => exportSession("json"));
    els.expPdf?.addEventListener("click", () => exportSession("pdf"));
    els.clearBtn?.addEventListener("click", () => {
      const sess = ensureActiveSession();
      sess.messages = [];
      clearErrorState();
      saveState();
      renderChat();
    });

    els.toggleNotesBtn?.addEventListener("click", openNotesModal);
    els.closeNotesBtn?.addEventListener("click", closeNotesModal);
    els.refreshNotesBtn?.addEventListener("click", syncNotesFromServer);
    els.notesSearchInput?.addEventListener("input", renderNotesModal);
    els.notesModal?.addEventListener("click", (e) => {
      if (e.target === els.notesModal) closeNotesModal();
    });

    els.toggleSourcesBtn?.addEventListener("click", () => {
      const hidden = els.sourcesPanel?.classList.toggle("hidden");
      els.toggleSourcesBtn?.setAttribute("aria-expanded", String(!hidden));
      renderSourcesPanel();
    });
    els.closeSourcesBtn?.addEventListener("click", () => {
      els.sourcesPanel?.classList.add("hidden");
      els.toggleSourcesBtn?.setAttribute("aria-expanded", "false");
    });

    els.adminToggleBtn?.addEventListener("click", () => {
      const hidden = els.adminPanel?.classList.toggle("hidden");
      if (!hidden) loadAdminUsers();
    });
    els.refreshUsersBtn?.addEventListener("click", loadAdminUsers);

    const syncSettings = () => {
      if (els.modelSelect) state.settings.model = normalizeModelId(els.modelSelect.value);
      if (els.aiMode) state.settings.mode = els.aiMode.value;
      if (els.outputFormatSelect) state.settings.outputFormat = els.outputFormatSelect.value;
      if (els.personalToggle) state.settings.personalMode = els.personalToggle.checked;
      if (els.webSearchToggle) state.settings.webSearch = els.webSearchToggle.checked;
      if (els.autoSpeakToggle) state.settings.autoSpeak = els.autoSpeakToggle.checked;
      if (els.voiceReplyToggle) state.settings.voiceReply = els.voiceReplyToggle.checked;
      if (els.voiceLangSelect) state.settings.voiceLang = els.voiceLangSelect.value;
      if (els.voiceRateInput) state.settings.voiceRate = Number(els.voiceRateInput.value) || 1.0;
      saveState();
    };

    if (els.modelSelect) els.modelSelect.value = normalizeModelId(state.settings.model);
    if (els.aiMode) els.aiMode.value = state.settings.mode;
    if (els.outputFormatSelect) els.outputFormatSelect.value = state.settings.outputFormat;
    if (els.personalToggle) els.personalToggle.checked = state.settings.personalMode;
    if (els.webSearchToggle) els.webSearchToggle.checked = state.settings.webSearch;
    if (els.autoSpeakToggle) els.autoSpeakToggle.checked = state.settings.autoSpeak;
    if (els.voiceReplyToggle) els.voiceReplyToggle.checked = state.settings.voiceReply;
    if (els.voiceLangSelect) els.voiceLangSelect.value = state.settings.voiceLang;
    if (els.voiceRateInput) els.voiceRateInput.value = String(state.settings.voiceRate);

    for (const el of [
      els.modelSelect,
      els.aiMode,
      els.outputFormatSelect,
      els.personalToggle,
      els.webSearchToggle,
      els.autoSpeakToggle,
      els.voiceReplyToggle,
      els.voiceLangSelect,
      els.voiceRateInput,
    ]) {
      el?.addEventListener("change", syncSettings);
    }

    els.toolsBtn?.addEventListener("click", () => els.toolsMenu?.classList.toggle("hidden"));
    els.menuUploadBtn?.addEventListener("click", () => {
      els.toolsMenu?.classList.add("hidden");
      els.fileInput?.click();
    });
    els.fileInput?.addEventListener("change", (e) => {
      uploadFiles(e.target.files);
      e.target.value = "";
    });

    // Camera & clipboard image paste
    els.cameraBtn?.addEventListener("click", openCameraCapture);
    els.webcamCaptureBtn?.addEventListener("click", captureWebcamPhoto);
    els.webcamCancelBtn?.addEventListener("click", stopWebcam);
    els.webcamModal?.addEventListener("click", (e) => {
      if (e.target === els.webcamModal) stopWebcam();
    });
    els.cameraInput?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        addImageAttachment(await fileToImageAttachment(file));
      } catch {
        notify("Could not read camera photo.", "error");
      }
      e.target.value = "";
    });

    document.addEventListener("paste", async (event) => {
      if (!state.token) return;
      const items = Array.from(event.clipboardData?.items || []);
      const imageItems = items.filter((it) => it.type && it.type.startsWith("image/"));
      if (!imageItems.length) return;
      event.preventDefault();
      for (const item of imageItems) {
        const file = item.getAsFile();
        if (!file) continue;
        try {
          addImageAttachment(await fileToImageAttachment(file));
        } catch {
          notify("Could not read pasted image.", "error");
        }
      }
    });

    const composerCard = document.querySelector(".composer-card, .composer-wrap");
    if (composerCard) {
      composerCard.addEventListener("dragover", (e) => {
        e.preventDefault();
        composerCard.classList.add("drag-over");
      });
      composerCard.addEventListener("dragleave", () => {
        composerCard.classList.remove("drag-over");
      });
      composerCard.addEventListener("drop", (e) => {
        e.preventDefault();
        composerCard.classList.remove("drag-over");
        if (e.dataTransfer?.files?.length) uploadFiles(e.dataTransfer.files);
      });
    }

    els.menuSourceBtn?.addEventListener("click", () => {
      els.toolsMenu?.classList.add("hidden");
      const src = (window.prompt("Enter source URL or citation:") || "").trim();
      if (src) {
        state.sources.push(src);
        saveState();
        renderChips();
      }
    });
    els.menuScreenBtn?.addEventListener("click", () => {
      els.toolsMenu?.classList.add("hidden");
      notify("Screen selection is not available in this browser build.");
    });
    els.menuImageBtn?.addEventListener("click", () => {
      els.toolsMenu?.classList.add("hidden");
      runImageTool();
    });
    els.menuMusicBtn?.addEventListener("click", () => {
      els.toolsMenu?.classList.add("hidden");
      runMusicTool();
    });
    els.menuVideoBtn?.addEventListener("click", () => {
      els.toolsMenu?.classList.add("hidden");
      runVideoTool();
    });
    els.menuSkillsBtn?.addEventListener("click", () => {
      els.skillsSubmenu?.classList.toggle("hidden");
      if (els.skillsSubmenu && !els.skillsSubmenu.innerHTML) {
        els.skillsSubmenu.innerHTML =
          '<button type="button" class="menu-item" data-cmd="/deep ">/deep (rigorous analysis)</button>' +
          '<button type="button" class="menu-item" data-cmd="/steps ">/steps (step-by-step)</button>' +
          '<button type="button" class="menu-item" data-action="book">Generate Book (.docx)</button>';
        els.skillsSubmenu.querySelectorAll("button").forEach((btn) => {
          btn.addEventListener("click", () => {
            const action = btn.getAttribute("data-action");
            els.skillsSubmenu?.classList.add("hidden");
            els.toolsMenu?.classList.add("hidden");
            if (action === "book") {
              runBookTool();
              return;
            }
            if (els.promptInput) {
              els.promptInput.value = (btn.getAttribute("data-cmd") || "") + els.promptInput.value;
              autoResizePrompt();
              els.promptInput.focus();
            }
          });
        });
      }
    });

    document.querySelectorAll(".starter-card").forEach((card) => {
      card.addEventListener("click", () => {
        const p = card.getAttribute("data-prompt") || "";
        if (p) sendChat(p);
      });
    });

    els.sendBtn?.addEventListener("click", () => {
      const txt = (els.promptInput?.value || "").trim();
      if (!txt) return;
      els.promptInput.value = "";
      resetPromptHeight();
      sendChat(txt);
    });

    els.promptInput?.addEventListener("input", autoResizePrompt);

    els.promptInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        els.sendBtn?.click();
      }
    });

    els.stopBtn?.addEventListener("click", () => state.abortController?.abort());

    els.voiceMenuBtn?.addEventListener("click", () => {
      const hidden = els.voicePopover?.classList.toggle("hidden");
      els.voiceMenuBtn?.setAttribute("aria-expanded", String(!hidden));
    });

    els.liveToggleBtn?.addEventListener("click", () => {
      if (state.liveActive) stopLiveSession();
      else startLiveSession();
    });
    els.stopVoiceBtn?.addEventListener("click", stopLiveSession);
    els.micBtn?.addEventListener("click", () => {
      if (state.liveActive) stopLiveSession();
      else startLiveSession();
    });

    document.addEventListener("click", (e) => {
      const t = e.target;
      if (els.toolsMenu && !els.toolsMenu.contains(t) && !els.toolsBtn?.contains(t)) {
        els.toolsMenu.classList.add("hidden");
        els.skillsSubmenu?.classList.add("hidden");
      }
      if (els.voicePopover && !els.voicePopover.contains(t) && !els.voiceMenuBtn?.contains(t)) {
        els.voicePopover.classList.add("hidden");
        els.voiceMenuBtn?.setAttribute("aria-expanded", "false");
      }
      document.querySelectorAll(".msg-more-wrap").forEach((wrap) => {
        if (!wrap.contains(t)) {
          wrap.querySelector(".msg-more-menu")?.classList.add("hidden");
        }
      });
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (els.notesModal && !els.notesModal.classList.contains("hidden")) {
          closeNotesModal();
        }
        if (els.webcamModal && !els.webcamModal.classList.contains("hidden")) {
          stopWebcam();
        }
      }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    cacheElements();
    bindEvents();
    autoResizePrompt();
    checkBackendHealth();
    if (state.token) {
      createNewSession(true);
    }
    syncAuthVisibility();
    renderSessionList();
    renderChat();
    renderChips();
    if (state.token) {
      refreshMe();
      syncNotesFromServer();
    }
  });
})();
