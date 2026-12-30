/* js/app.js — Gezehegn AI Frontend (All-in-One: Exact index.html IDs, Auth, Admin, Streaming, Media, Books, Duplex /live WS) */
(() => {
  "use strict";

  const DEFAULT_BACKEND_URL = "https://gezehegn-ai-backend-1.onrender.com";
  const HEALTH_TIMEOUT_MS = 75000;
  const AUTH_TIMEOUT_MS = 75000;
  const STORAGE_KEYS = {
    backendUrl: "geze_backend_url",
    token: "geze_auth_token",
    user: "geze_auth_user",
    sessions: "geze_sessions_v1",
    activeSessionId: "geze_active_session_v1",
    files: "geze_uploaded_files_v1",
    settings: "geze_settings_v1",
  };

  const state = {
    backendUrl: (localStorage.getItem(STORAGE_KEYS.backendUrl) || DEFAULT_BACKEND_URL).replace(/\/+$/, ""),
    token: localStorage.getItem(STORAGE_KEYS.token) || "",
    user: safeJsonParse(localStorage.getItem(STORAGE_KEYS.user), null),
    sessions: safeJsonParse(localStorage.getItem(STORAGE_KEYS.sessions), []),
    activeSessionId: localStorage.getItem(STORAGE_KEYS.activeSessionId) || "",
    uploadedFiles: safeJsonParse(localStorage.getItem(STORAGE_KEYS.files), []),
    sources: [],
    settings: Object.assign(
      {
        model: "gemini-3.5-flash-lite",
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
      safeJsonParse(localStorage.getItem(STORAGE_KEYS.settings), {})
    ),
    authMode: "login",
    isStreaming: false,
    isVideoPolling: false,
    abortController: null,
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
  };

  const els = {};

  function safeJsonParse(raw, fallback) {
    if (!raw) return fallback;
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  function $(id) {
    return document.getElementById(id);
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
    localStorage.setItem(STORAGE_KEYS.backendUrl, state.backendUrl);
    if (state.token) localStorage.setItem(STORAGE_KEYS.token, state.token);
    else localStorage.removeItem(STORAGE_KEYS.token);
    if (state.user) localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(state.user));
    else localStorage.removeItem(STORAGE_KEYS.user);
    localStorage.setItem(STORAGE_KEYS.sessions, JSON.stringify(state.sessions.slice(-60)));
    localStorage.setItem(STORAGE_KEYS.activeSessionId, state.activeSessionId || "");
    localStorage.setItem(STORAGE_KEYS.files, JSON.stringify(state.uploadedFiles.slice(-30)));
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(state.settings));
  }

  function ensureActiveSession() {
    let sess = state.sessions.find((s) => s.id === state.activeSessionId);
    if (!sess) {
      sess = {
        id: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        title: "New Chat",
        createdAt: new Date().toISOString(),
        messages: [],
      };
      state.sessions.unshift(sess);
      state.activeSessionId = sess.id;
      saveState();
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

  function setStatus(text) {
    if (els.status) els.status.textContent = text;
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
      options.timeoutMs || 90000
    );
    if (resp.status === 401) {
      handleUnauthorized();
    }
    return resp;
  }

  function handleUnauthorized() {
    state.token = "";
    state.user = null;
    saveState();
    stopLiveSession();
    syncAuthVisibility();
  }

  function syncAuthVisibility() {
    const authed = Boolean(state.token && state.user);
    if (els.authGate) els.authGate.classList.toggle("hidden", authed);
    if (els.appShell) els.appShell.classList.toggle("hidden", !authed);

    if (els.userBadge) {
      els.userBadge.textContent = authed ? `${state.user.email} · ${state.user.role}` : "";
    }
    if (els.quotaBadge) {
      if (authed) {
        const u = state.user;
        els.quotaBadge.textContent =
          `Chat ${u.chats_used_today ?? 0}/${u.daily_chat_limit ?? 100} · ` +
          `Img ${u.images_used_today ?? 0}/${u.daily_image_limit ?? 10} · ` +
          `Mus ${u.music_used_today ?? 0}/${u.daily_music_limit ?? 10} · ` +
          `Vid ${u.videos_used_today ?? 0}/${u.daily_video_limit ?? 5}`;
      } else {
        els.quotaBadge.textContent = "";
      }
    }
    const isAdmin = Boolean(authed && state.user.role === "admin");
    if (els.adminToggleBtn) els.adminToggleBtn.classList.toggle("hidden", !isAdmin);
    if (!isAdmin && els.adminPanel) els.adminPanel.classList.add("hidden");
  }

  // Non-blocking health check: never blocks Login/Register, treats any HTTP response as reachable.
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
    els.backendHint.textContent = `Cold-start/check timed out; you can still try Login/Register`;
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
      if (state.user.role === "admin" && els.adminPanel && !els.adminPanel.classList.contains("hidden")) {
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
      saveState();
      syncAuthVisibility();
      renderSessionList();
      renderChat();
      renderChips();
      notify(state.authMode === "register" ? "Account registered." : "Signed in.");
      if (state.user?.role === "admin") loadAdminUsers();
    } catch (err) {
      const msg = err?.name === "AbortError"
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
    try {
      if (allDevices && state.token) {
        await apiFetch("/auth/logout-all", { method: "POST" });
      }
    } catch {
      // ignore
    }
    stopLiveSession();
    state.token = "";
    state.user = null;
    saveState();
    syncAuthVisibility();
    notify(allDevices ? "Signed out of all devices." : "Signed out.");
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

      const speakBtn = document.createElement("button");
      speakBtn.type = "button";
      speakBtn.className = "pill-btn";
      speakBtn.textContent = "Speak";
      speakBtn.addEventListener("click", () => speakText(msg.content || ""));
      actions.appendChild(speakBtn);

      const docxBtn = document.createElement("button");
      docxBtn.type = "button";
      docxBtn.className = "pill-btn";
      docxBtn.textContent = "DOCX";
      docxBtn.addEventListener("click", () => exportDocx(sessionPrompt || "Prompt", msg.content || ""));
      actions.appendChild(docxBtn);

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

  function renderChips() {
    if (!els.activeChips) return;
    els.activeChips.innerHTML = "";

    for (const f of state.uploadedFiles) {
      const chip = document.createElement("span");
      chip.className = "chip";
      chip.textContent = `File: ${f.original_name}`;
      els.activeChips.appendChild(chip);
    }
    for (const s of state.sources) {
      const chip = document.createElement("span");
      chip.className = "chip";
      chip.textContent = `Source: ${s}`;
      els.activeChips.appendChild(chip);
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
    const utter = new SpeechSynthesisUtterance(text.slice(0, 1500));
    utter.lang = state.settings.voiceLang || "en-US";
    utter.rate = Number(state.settings.voiceRate) || 1.0;
    window.speechSynthesis.speak(utter);
  }

  async function exportDocx(prompt, reply) {
    try {
      const resp = await apiFetch("/export/docx", {
        method: "POST",
        body: JSON.stringify({
          prompt,
          reply,
          model: state.settings.model,
          timestamp: new Date().toISOString(),
        }),
      });
      if (!resp.ok) return notify("DOCX export failed.", "error");
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "gezehegn_response.docx";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      notify(`DOCX error: ${err.message}`, "error");
    }
  }

  function exportSession(format) {
    const sess = ensureActiveSession();
    const msgs = sess.messages || [];
    let content = "";
    let mime = "text/plain";
    let ext = "txt";

    if (format === "md") {
      ext = "md";
      content = `# ${sess.title}\n\n` + msgs.map((m) => `**${m.role}:** ${m.content}`).join("\n\n");
    } else if (format === "json") {
      ext = "json";
      mime = "application/json";
      content = JSON.stringify(sess, null, 2);
    } else if (format === "csv") {
      ext = "csv";
      mime = "text/csv";
      content = "role,content\n" + msgs.map((m) => `"${m.role}","${String(m.content || "").replace(/"/g, '""')}"`).join("\n");
    } else {
      content = msgs.map((m) => `${m.role.toUpperCase()}: ${m.content}`).join("\n\n");
    }

    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${sess.id}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // ---------- Streaming Chat ----------
  function buildChatPayload(prompt) {
    const msgs = getActiveMessages();
    const history = msgs.slice(-12).map((m) => ({ role: m.role, content: m.content || "" }));
    const fileIds = state.uploadedFiles.map((f) => f.stored_name).filter(Boolean);
    const docContext = state.uploadedFiles
      .filter((f) => f.extracted_text)
      .map((f) => `[${f.original_name}]\n${f.extracted_text}`)
      .join("\n\n")
      .slice(0, 10000);

    return {
      prompt,
      history,
      document_context: docContext || null,
      file_ids: fileIds,
      client_time: new Date().toISOString(),
      client_local_time: new Date().toLocaleString(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Addis_Ababa",
      model: state.settings.model,
      max_output_tokens: 2048,
      save_file: Boolean(state.settings.saveFile),
      personal_mode: Boolean(state.settings.personalMode),
      web_search: Boolean(state.settings.webSearch),
      mode: state.settings.mode,
      output_format: state.settings.outputFormat || null,
      sources: state.sources,
    };
  }

  async function sendChat(rawPrompt) {
    const prompt = (rawPrompt || "").trim();
    if (!prompt || state.isStreaming) return;
    if (!state.token) return syncAuthVisibility();

    const sess = ensureActiveSession();
    if (sess.messages.length === 0) sess.title = prompt.slice(0, 42);

    const userMsg = { role: "user", content: prompt };
    sess.messages.push(userMsg);
    if (els.welcome) els.welcome.classList.add("hidden");
    els.chatScroll?.appendChild(buildMessageElement(userMsg));

    const assistantMsg = { role: "assistant", content: "" };
    sess.messages.push(assistantMsg);
    const assistantEl = buildMessageElement(assistantMsg, prompt);
    const bodyEl = assistantEl.querySelector(".msg-body");
    els.chatScroll?.appendChild(assistantEl);
    if (els.chatScroll) els.chatScroll.scrollTop = els.chatScroll.scrollHeight;

    state.isStreaming = true;
    state.abortController = new AbortController();
    if (els.sendBtn) els.sendBtn.disabled = true;
    if (els.stopBtn) els.stopBtn.disabled = false;
    setStatus("Streaming...");

    try {
      const resp = await apiFetch("/chat/stream", {
        method: "POST",
        body: JSON.stringify(buildChatPayload(prompt)),
        signal: state.abortController.signal,
      });

      if (!resp.ok || !resp.body) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.detail || `HTTP ${resp.status}`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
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
        notify(err.message, "error");
        setStatus("Error.");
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
    if (!files || !files.length) return;
    const fd = new FormData();
    for (const f of files) fd.append("files", f);
    setStatus("Uploading...");
    try {
      const resp = await apiFetch("/upload", { method: "POST", body: fd });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) return notify(data.detail || "Upload failed.", "error");
      for (const item of data.uploaded || []) state.uploadedFiles.push(item);
      saveState();
      renderChips();
      notify(`Uploaded ${(data.uploaded || []).length} file(s).`);
    } catch (err) {
      notify(`Upload error: ${err.message}`, "error");
    } finally {
      setStatus("Ready.");
    }
  }

  function promptForMedia(label) {
    const existing = (els.promptInput?.value || "").trim();
    if (existing) return existing;
    return (window.prompt(`Enter ${label} prompt:`) || "").trim();
  }

  async function runImageTool() {
    const prompt = promptForMedia("image");
    if (!prompt) return;
    setStatus("Generating image...");
    try {
      const resp = await apiFetch("/image", {
        method: "POST",
        body: JSON.stringify({ prompt, model: "black-forest-labs/FLUX.1-schnell" }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) return notify(data.detail || "Image generation failed.", "error");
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
    } catch (err) {
      notify(`Image error: ${err.message}`, "error");
    } finally {
      setStatus("Ready.");
    }
  }

  async function runMusicTool() {
    const prompt = promptForMedia("music");
    if (!prompt) return;
    setStatus("Generating music...");
    try {
      const resp = await apiFetch("/music", {
        method: "POST",
        body: JSON.stringify({ prompt }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) return notify(data.detail || "Music generation failed.", "error");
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
    } catch (err) {
      notify(`Music error: ${err.message}`, "error");
    } finally {
      setStatus("Ready.");
    }
  }

  async function runVideoTool() {
    if (state.isVideoPolling) return notify("A video job is already running.");
    const prompt = promptForMedia("video");
    if (!prompt) return;
    state.isVideoPolling = true;
    if (els.menuVideoBtn) els.menuVideoBtn.disabled = true;
    setStatus("Starting video job...");
    try {
      const resp = await apiFetch("/video", {
        method: "POST",
        body: JSON.stringify({ prompt }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) return notify(data.detail || "Video job failed.", "error");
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
          notify(st.error || "Video failed.", "error");
          break;
        }
      }
      refreshMe();
    } catch (err) {
      notify(`Video error: ${err.message}`, "error");
    } finally {
      state.isVideoPolling = false;
      if (els.menuVideoBtn) els.menuVideoBtn.disabled = false;
      setStatus("Ready.");
    }
  }

  async function runBookTool() {
    const topic = promptForMedia("book topic");
    if (!topic) return;
    const chapters = parseInt(window.prompt("Number of chapters:", "6") || "6", 10) || 6;
    const audience = (window.prompt("Audience level:", "University") || "University").trim();
    setStatus("Generating book...");
    try {
      notify("Generating book... this can take a minute.");
      const resp = await apiFetch("/book/generate", {
        method: "POST",
        body: JSON.stringify({
          topic,
          chapters,
          audience_level: audience,
          model: state.settings.model,
          mode: state.settings.mode,
          include_exercises: true,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) return notify(data.detail || "Book generation failed.", "error");
      if (data.docx_base64) {
        const bytes = Uint8Array.from(atob(data.docx_base64), (c) => c.charCodeAt(0));
        const blob = new Blob([bytes], {
          type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = data.filename || "book.docx";
        a.click();
        URL.revokeObjectURL(url);
      }
      const sess = ensureActiveSession();
      sess.messages.push({
        role: "assistant",
        content: `Generated book: **${data.title}** (${(data.chapters || []).length} chapters).`,
      });
      saveState();
      renderChat();
      refreshMe();
    } catch (err) {
      notify(`Book error: ${err.message}`, "error");
    } finally {
      setStatus("Ready.");
    }
  }

  // ---------- Admin Panel ----------
  async function loadAdminUsers() {
    if (!els.adminUsersBody || state.user?.role !== "admin") return;
    try {
      const resp = await apiFetch("/admin/users");
      if (!resp.ok) return;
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
            daily_chat_limit: parseInt(tr.querySelector(".adm-chat-lim")?.value || "100", 10),
            daily_image_limit: parseInt(tr.querySelector(".adm-img-lim")?.value || "10", 10),
          };
          const r = await apiFetch(`/admin/users/${u.id}`, {
            method: "PATCH",
            body: JSON.stringify(payload),
          });
          notify(r.ok ? `Updated user ${u.email}` : "Admin update failed", r.ok ? "info" : "error");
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
      const b64 = floatTo16BitPcmBase64(ev.inputBuffer.getChannelData(0));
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
      } else if (msg.type === "delta") {
        if (!liveMsgRef) {
          const sess = ensureActiveSession();
          liveMsgRef = { role: "assistant", content: "" };
          sess.messages.push(liveMsgRef);
          if (els.welcome) els.welcome.classList.add("hidden");
          const el = buildMessageElement(liveMsgRef);
          liveBodyEl = el.querySelector(".msg-body");
          els.chatScroll?.appendChild(el);
        }
        liveMsgRef.content += msg.delta || "";
        if (liveBodyEl) renderRichMarkdown(liveBodyEl, liveMsgRef.content);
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
      const sess = {
        id: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        title: "New Chat",
        createdAt: new Date().toISOString(),
        messages: [],
      };
      state.sessions.unshift(sess);
      state.activeSessionId = sess.id;
      saveState();
      renderSessionList();
      renderChat();
      closeDrawer();
    });

    els.statusActionBtn?.addEventListener("click", () => els.newChatBtn?.click());
    els.historySearch?.addEventListener("input", renderSessionList);
    els.searchBox?.addEventListener("input", renderChat);

    els.exportMdBtn?.addEventListener("click", () => exportSession("md"));
    els.expTxt?.addEventListener("click", () => exportSession("txt"));
    els.expCsv?.addEventListener("click", () => exportSession("csv"));
    els.exportJsonBtn?.addEventListener("click", () => exportSession("json"));
    els.expPdf?.addEventListener("click", () => window.print());
    els.clearBtn?.addEventListener("click", () => {
      const sess = ensureActiveSession();
      sess.messages = [];
      saveState();
      renderChat();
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
      if (els.modelSelect) state.settings.model = els.modelSelect.value;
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

    if (els.modelSelect) els.modelSelect.value = state.settings.model;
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
      sendChat(txt);
    });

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
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    cacheElements();
    bindEvents();
    checkBackendHealth();
    syncAuthVisibility();
    renderSessionList();
    renderChat();
    renderChips();
    if (state.token) refreshMe();
  });
})();
