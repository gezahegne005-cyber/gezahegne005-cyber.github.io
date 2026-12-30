/* js/app.js — Gezehegn AI Frontend (Auth, Streaming Chat, Media, Books, Duplex /live WS) */
(() => {
  "use strict";

  const DEFAULT_BACKEND_URL = "https://gezehegn-ai-backend.onrender.com";
  const STORAGE_KEYS = {
    backendUrl: "geze_backend_url",
    token: "geze_auth_token",
    user: "geze_auth_user",
    history: "geze_chat_history_v1",
    files: "geze_uploaded_files_v1",
    settings: "geze_settings_v1",
  };

  const state = {
    backendUrl: (localStorage.getItem(STORAGE_KEYS.backendUrl) || DEFAULT_BACKEND_URL).replace(/\/+$/, ""),
    token: localStorage.getItem(STORAGE_KEYS.token) || "",
    user: safeJsonParse(localStorage.getItem(STORAGE_KEYS.user), null),
    history: safeJsonParse(localStorage.getItem(STORAGE_KEYS.history), []),
    uploadedFiles: safeJsonParse(localStorage.getItem(STORAGE_KEYS.files), []),
    settings: Object.assign(
      {
        model: "gemini-3.5-flash-lite",
        mode: "general",
        personalMode: false,
        webSearch: false,
        saveFile: true,
        voiceReply: true,
        outputFormat: "",
      },
      safeJsonParse(localStorage.getItem(STORAGE_KEYS.settings), {})
    ),
    isStreaming: false,
    abortController: null,
    // Live duplex WebSocket state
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
      "backendUrlInput",
      "authStatus",
      "authModal",
      "authTabLogin",
      "authTabRegister",
      "authForm",
      "authEmail",
      "authPassword",
      "logoutBtn",
      "logoutAllBtn",
      "userBadge",
      "quotaBadge",
      "messages",
      "chatForm",
      "promptInput",
      "sendBtn",
      "stopBtn",
      "clearChatBtn",
      "modelSelect",
      "modeSelect",
      "outputFormatSelect",
      "personalModeToggle",
      "webSearchToggle",
      "saveFileToggle",
      "voiceReplyToggle",
      "uploadInput",
      "fileList",
      "sourcesInput",
      "imagePromptInput",
      "imageBtn",
      "musicPromptInput",
      "musicBtn",
      "videoPromptInput",
      "videoBtn",
      "videoStatus",
      "bookTopicInput",
      "bookChaptersInput",
      "bookAudienceInput",
      "bookBtn",
      "liveToggleBtn",
      "liveStatus",
      "adminPanel",
      "adminRefreshBtn",
      "adminUsersBody",
      "toastContainer",
    ];
    for (const id of ids) {
      els[id] = $(id);
    }
  }

  function notify(message, type = "info") {
    console[type === "error" ? "error" : "log"](`[Gezehegn AI] ${message}`);
    if (!els.toastContainer) return;
    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    els.toastContainer.appendChild(toast);
    setTimeout(() => toast.remove(), 4500);
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEYS.backendUrl, state.backendUrl);
    if (state.token) {
      localStorage.setItem(STORAGE_KEYS.token, state.token);
    } else {
      localStorage.removeItem(STORAGE_KEYS.token);
    }
    if (state.user) {
      localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(state.user));
    } else {
      localStorage.removeItem(STORAGE_KEYS.user);
    }
    localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(state.history.slice(-60)));
    localStorage.setItem(STORAGE_KEYS.files, JSON.stringify(state.uploadedFiles.slice(-30)));
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(state.settings));
  }

  function wsUrlFromHttp(httpUrl) {
    if (httpUrl.startsWith("https://")) return "wss://" + httpUrl.slice(8);
    if (httpUrl.startsWith("http://")) return "ws://" + httpUrl.slice(7);
    return httpUrl;
  }

  async function apiFetch(path, options = {}) {
    const headers = Object.assign({}, options.headers || {});
    if (state.token && !headers.Authorization) {
      headers.Authorization = `Bearer ${state.token}`;
    }
    if (!(options.body instanceof FormData) && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    const resp = await fetch(`${state.backendUrl}${path}`, Object.assign({}, options, { headers }));
    if (resp.status === 401) {
      handleUnauthorized();
    }
    return resp;
  }

  function handleUnauthorized() {
    state.token = "";
    state.user = null;
    saveState();
    updateAuthUI();
    stopLiveSession();
    openAuthModal(true);
  }

  function openAuthModal(show) {
    if (!els.authModal) return;
    els.authModal.classList.toggle("hidden", !show);
    els.authModal.style.display = show ? "flex" : "none";
  }

  function updateAuthUI() {
    const u = state.user;
    if (els.userBadge) {
      els.userBadge.textContent = u ? `${u.email} (${u.role})` : "Signed out";
    }
    if (els.quotaBadge) {
      if (u) {
        els.quotaBadge.textContent =
          `Chat ${u.chats_used_today ?? 0}/${u.daily_chat_limit ?? 100} · ` +
          `Img ${u.images_used_today ?? 0}/${u.daily_image_limit ?? 10} · ` +
          `Mus ${u.music_used_today ?? 0}/${u.daily_music_limit ?? 10} · ` +
          `Vid ${u.videos_used_today ?? 0}/${u.daily_video_limit ?? 5}`;
      } else {
        els.quotaBadge.textContent = "";
      }
    }
    if (els.adminPanel) {
      const isAdmin = Boolean(u && u.role === "admin");
      els.adminPanel.classList.toggle("hidden", !isAdmin);
      els.adminPanel.style.display = isAdmin ? "block" : "none";
    }
  }

  async function refreshMe() {
    if (!state.token) {
      updateAuthUI();
      return;
    }
    try {
      const resp = await apiFetch("/auth/me");
      if (!resp.ok) return;
      state.user = await resp.json();
      saveState();
      updateAuthUI();
      if (state.user.role === "admin") {
        loadAdminUsers();
      }
    } catch {
      // ignore transient network errors
    }
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    const email = (els.authEmail?.value || "").trim();
    const password = els.authPassword?.value || "";
    const isRegister = els.authTabRegister?.classList.contains("active");
    const endpoint = isRegister ? "/auth/register" : "/auth/login";

    if (!email || !password) {
      notify("Enter email and password.", "error");
      return;
    }

    try {
      const resp = await fetch(`${state.backendUrl}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        notify(data.detail || "Authentication failed.", "error");
        return;
      }
      state.token = data.token || data.access_token || "";
      state.user = data.user || null;
      saveState();
      updateAuthUI();
      openAuthModal(false);
      notify(isRegister ? "Account created." : "Signed in.", "info");
      if (state.user?.role === "admin") {
        loadAdminUsers();
      }
    } catch (err) {
      notify(`Auth error: ${err.message}`, "error");
    }
  }

  async function logout(allDevices = false) {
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
    updateAuthUI();
    openAuthModal(true);
  }

  // ---------- Chat Rendering & Export ----------
  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderMessage(role, content, meta = {}) {
    if (!els.messages) return null;
    const wrap = document.createElement("div");
    wrap.className = `msg msg-${role}`;

    const header = document.createElement("div");
    header.className = "msg-header";
    header.textContent = role === "user" ? "You" : "Gezehegn AI";
    wrap.appendChild(header);

    const body = document.createElement("div");
    body.className = "msg-body";
    body.innerHTML = `<pre class="msg-text">${escapeHtml(content)}</pre>`;
    wrap.appendChild(body);

    if (role === "assistant" && meta.prompt) {
      const actions = document.createElement("div");
      actions.className = "msg-actions";

      const docxBtn = document.createElement("button");
      docxBtn.type = "button";
      docxBtn.textContent = "Export DOCX";
      docxBtn.addEventListener("click", () => exportDocx(meta.prompt, body.textContent || content));
      actions.appendChild(docxBtn);

      const speakBtn = document.createElement("button");
      speakBtn.type = "button";
      speakBtn.textContent = "Speak";
      speakBtn.addEventListener("click", () => speakText(body.textContent || content));
      actions.appendChild(speakBtn);

      wrap.appendChild(actions);
    }

    els.messages.appendChild(wrap);
    els.messages.scrollTop = els.messages.scrollHeight;
    return wrap;
  }

  function renderHistory() {
    if (!els.messages) return;
    els.messages.innerHTML = "";
    for (const turn of state.history) {
      renderMessage(turn.role, turn.content);
    }
  }

  function speakText(text) {
    if (!("speechSynthesis" in window) || !text) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.slice(0, 1200));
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
      if (!resp.ok) {
        notify("DOCX export failed.", "error");
        return;
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "gezehegn_response.docx";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      notify(`Export error: ${err.message}`, "error");
    }
  }

  function buildChatPayload(prompt) {
    const sources = (els.sourcesInput?.value || "")
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter(Boolean);

    const fileIds = state.uploadedFiles.map((f) => f.stored_name).filter(Boolean);
    const docContext = state.uploadedFiles
      .filter((f) => f.extracted_text)
      .map((f) => `[${f.original_name}]\n${f.extracted_text}`)
      .join("\n\n")
      .slice(0, 10000);

    return {
      prompt,
      history: state.history.slice(-12),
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
      sources,
    };
  }

  async function sendChat(prompt) {
    if (!prompt.trim() || state.isStreaming) return;
    if (!state.token) {
      openAuthModal(true);
      return;
    }

    state.isStreaming = true;
    state.abortController = new AbortController();
    if (els.sendBtn) els.sendBtn.disabled = true;
    if (els.stopBtn) els.stopBtn.disabled = false;

    renderMessage("user", prompt);
    state.history.push({ role: "user", content: prompt });

    const assistantWrap = renderMessage("assistant", "", { prompt });
    const preEl = assistantWrap?.querySelector("pre.msg-text");

    let fullReply = "";
    try {
      const resp = await apiFetch("/chat/stream", {
        method: "POST",
        body: JSON.stringify(buildChatPayload(prompt)),
        signal: state.abortController.signal,
      });

      if (!resp.ok || !resp.body) {
        const errData = await resp.json().catch(() => ({}));
        throw new Error(errData.detail || `HTTP ${resp.status}`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const raw = line.slice(6).trim();
          if (!raw || raw === "[DONE]") continue;
          try {
            const parsed = JSON.parse(raw);
            if (parsed.error) {
              throw new Error(parsed.error);
            }
            if (parsed.delta) {
              fullReply += parsed.delta;
              if (preEl) preEl.textContent = fullReply;
              if (els.messages) els.messages.scrollTop = els.messages.scrollHeight;
            }
          } catch (e) {
            if (e instanceof SyntaxError) continue;
            throw e;
          }
        }
      }

      state.history.push({ role: "assistant", content: fullReply });
      saveState();
      refreshMe();
      if (state.settings.voiceReply && fullReply) {
        speakText(fullReply);
      }
    } catch (err) {
      if (err.name !== "AbortError") {
        const msg = `Error: ${err.message}`;
        if (preEl) preEl.textContent = msg;
        notify(msg, "error");
      }
    } finally {
      state.isStreaming = false;
      state.abortController = null;
      if (els.sendBtn) els.sendBtn.disabled = false;
      if (els.stopBtn) els.stopBtn.disabled = true;
    }
  }

  // ---------- File Uploads ----------
  async function handleFileUpload(files) {
    if (!files || !files.length) return;
    if (!state.token) {
      openAuthModal(true);
      return;
    }
    const fd = new FormData();
    for (const f of files) fd.append("files", f);

    try {
      const resp = await apiFetch("/upload", { method: "POST", body: fd });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        notify(data.detail || "Upload failed.", "error");
        return;
      }
      for (const item of data.uploaded || []) {
        state.uploadedFiles.push(item);
      }
      saveState();
      renderFileList();
      notify(`Uploaded ${(data.uploaded || []).length} file(s).`);
    } catch (err) {
      notify(`Upload error: ${err.message}`, "error");
    }
  }

  function renderFileList() {
    if (!els.fileList) return;
    els.fileList.innerHTML = "";
    for (const f of state.uploadedFiles) {
      const li = document.createElement("li");
      li.textContent = `${f.original_name} (${f.status || "ready"})`;
      els.fileList.appendChild(li);
    }
  }

  // ---------- Image, Music, Video, Book ----------
  async function generateImage() {
    const prompt = (els.imagePromptInput?.value || els.promptInput?.value || "").trim();
    if (!prompt) return notify("Enter an image prompt.", "error");
    try {
      const resp = await apiFetch("/image", {
        method: "POST",
        body: JSON.stringify({ prompt, model: "black-forest-labs/FLUX.1-schnell" }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) return notify(data.detail || "Image generation failed.", "error");
      const wrap = renderMessage("assistant", `Generated image: ${prompt}`);
      if (wrap && data.image_data_url) {
        const img = document.createElement("img");
        img.src = data.image_data_url;
        img.alt = prompt;
        img.style.maxWidth = "100%";
        img.style.borderRadius = "8px";
        wrap.appendChild(img);
      }
      refreshMe();
    } catch (err) {
      notify(`Image error: ${err.message}`, "error");
    }
  }

  async function generateMusic() {
    const prompt = (els.musicPromptInput?.value || els.promptInput?.value || "").trim();
    if (!prompt) return notify("Enter a music prompt.", "error");
    try {
      const resp = await apiFetch("/music", {
        method: "POST",
        body: JSON.stringify({ prompt }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) return notify(data.detail || "Music generation failed.", "error");
      const wrap = renderMessage("assistant", `Generated music: ${prompt}`);
      if (wrap && data.audio_base64) {
        const audio = document.createElement("audio");
        audio.controls = true;
        audio.src = `data:${data.mime_type || "audio/mpeg"};base64,${data.audio_base64}`;
        wrap.appendChild(audio);
      }
      refreshMe();
    } catch (err) {
      notify(`Music error: ${err.message}`, "error");
    }
  }

  async function generateVideo() {
    const prompt = (els.videoPromptInput?.value || els.promptInput?.value || "").trim();
    if (!prompt) return notify("Enter a video prompt.", "error");
    try {
      const resp = await apiFetch("/video", {
        method: "POST",
        body: JSON.stringify({ prompt }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) return notify(data.detail || "Video job failed.", "error");
      const jobId = data.job_id;
      if (els.videoStatus) els.videoStatus.textContent = `Job ${jobId}: pending...`;

      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const stResp = await apiFetch(`/video/${jobId}`);
        const st = await stResp.json().catch(() => ({}));
        if (els.videoStatus) els.videoStatus.textContent = `Job ${jobId}: ${st.status}`;
        if (st.status === "completed" && st.video_url) {
          const wrap = renderMessage("assistant", `Generated video: ${prompt}`);
          if (wrap) {
            const vid = document.createElement("video");
            vid.controls = true;
            vid.src = st.video_url;
            vid.style.maxWidth = "100%";
            wrap.appendChild(vid);
          }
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
    }
  }

  async function generateBook() {
    const topic = (els.bookTopicInput?.value || "").trim();
    if (!topic) return notify("Enter a book topic.", "error");
    const chapters = parseInt(els.bookChaptersInput?.value || "6", 10) || 6;
    const audience = (els.bookAudienceInput?.value || "University").trim();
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
      renderMessage("assistant", `Generated book: **${data.title}** (${(data.chapters || []).length} chapters).`);
      refreshMe();
    } catch (err) {
      notify(`Book error: ${err.message}`, "error");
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
          <td>${u.is_active ? "Active" : "Suspended"}</td>
          <td>${u.daily_chat_limit}</td>
          <td>
            <button type="button" data-uid="${u.id}" data-active="${u.is_active ? 0 : 1}">
              ${u.is_active ? "Suspend" : "Activate"}
            </button>
          </td>
        `;
        tr.querySelector("button")?.addEventListener("click", async (ev) => {
          const btn = ev.currentTarget;
          const uid = btn.getAttribute("data-uid");
          const nextActive = btn.getAttribute("data-active") === "1";
          await apiFetch(`/admin/users/${uid}`, {
            method: "PATCH",
            body: JSON.stringify({ is_active: nextActive }),
          });
          loadAdminUsers();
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
    if (!b64) return;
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
      const input = ev.inputBuffer.getChannelData(0);
      const b64 = floatTo16BitPcmBase64(input);
      state.liveWs.send(
        JSON.stringify({
          type: "audio_pcm",
          sample_rate: 16000,
          audio_base64: b64,
        })
      );
    };

    state.micSource.connect(state.micProcessor);
    state.micProcessor.connect(state.audioCtxIn.destination);
  }

  function startSpeechRecognitionFallback() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      setLiveStatus("Live: WS fallback unavailable");
      return;
    }
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const last = ev.results[ev.results.length - 1];
      const txt = last?.[0]?.transcript?.trim();
      if (txt) sendChat(txt);
    };
    rec.onerror = () => setLiveStatus("Live: mic error");
    rec.start();
    state.recognition = rec;
    setLiveStatus("Live: SpeechRecognition fallback");
  }

  async function startLiveSession() {
    if (!state.token) {
      openAuthModal(true);
      return;
    }
    if (state.liveActive) return;

    state.liveActive = true;
    state.liveReady = false;
    setLiveStatus("Live: connecting...");

    const wsUrl = `${wsUrlFromHttp(state.backendUrl)}/live?token=${encodeURIComponent(state.token)}`;
    const ws = new WebSocket(wsUrl, [`bearer.${state.token}`]);
    state.liveWs = ws;

    let livePre = null;
    let liveText = "";

    ws.onopen = async () => {
      ws.send(JSON.stringify({ type: "session_start", mode: state.settings.mode }));
      state.pingTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "ping" }));
        }
      }, 25000);
      try {
        await startMicPcm16Stream();
      } catch (err) {
        notify(`Mic access failed: ${err.message}`, "error");
      }
    };

    ws.onmessage = (ev) => {
      const msg = safeJsonParse(ev.data, null);
      if (!msg) return;

      if (msg.type === "ready") {
        state.liveReady = true;
        setLiveStatus(`Live: duplex (${msg.model || "active"})`);
        return;
      }
      if (msg.type === "interrupted") {
        stopPlaybackQueue();
        liveText = "";
        return;
      }
      if (msg.type === "audio_delta") {
        enqueuePcm16Base64(msg.audio_base64, msg.sample_rate || 24000);
        return;
      }
      if (msg.type === "delta") {
        if (!livePre) {
          const wrap = renderMessage("assistant", "");
          livePre = wrap?.querySelector("pre.msg-text") || null;
        }
        liveText += msg.delta || "";
        if (livePre) livePre.textContent = liveText;
        return;
      }
      if (msg.type === "done") {
        if (liveText) {
          state.history.push({ role: "assistant", content: liveText });
          saveState();
        }
        livePre = null;
        liveText = "";
        return;
      }
      if (msg.type === "error") {
        notify(`Live error: ${msg.detail || "unknown"}`, "error");
      }
    };

    ws.onclose = (ev) => {
      const wasReady = state.liveReady;
      cleanupLiveResources(false);
      if (!wasReady && ev.code !== 1000) {
        startSpeechRecognitionFallback();
      }
    };

    ws.onerror = () => {
      setLiveStatus("Live: WS error");
    };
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
      for (const t of state.micStream.getTracks()) t.stop();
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
    setLiveStatus("Live: Off");
  }

  function stopLiveSession() {
    cleanupLiveResources(true);
  }

  // ---------- Event Bindings ----------
  function bindEvents() {
    if (els.backendUrlInput) {
      els.backendUrlInput.value = state.backendUrl;
      els.backendUrlInput.addEventListener("change", () => {
        state.backendUrl = (els.backendUrlInput.value || DEFAULT_BACKEND_URL).trim().replace(/\/+$/, "");
        saveState();
      });
    }

    els.authTabLogin?.addEventListener("click", () => {
      els.authTabLogin.classList.add("active");
      els.authTabRegister?.classList.remove("active");
    });
    els.authTabRegister?.addEventListener("click", () => {
      els.authTabRegister.classList.add("active");
      els.authTabLogin?.classList.remove("active");
    });
    els.authForm?.addEventListener("submit", handleAuthSubmit);
    els.logoutBtn?.addEventListener("click", () => logout(false));
    els.logoutAllBtn?.addEventListener("click", () => logout(true));

    els.chatForm?.addEventListener("submit", (e) => {
      e.preventDefault();
      const prompt = (els.promptInput?.value || "").trim();
      if (!prompt) return;
      els.promptInput.value = "";
      sendChat(prompt);
    });

    els.stopBtn?.addEventListener("click", () => {
      state.abortController?.abort();
    });

    els.clearChatBtn?.addEventListener("click", () => {
      state.history = [];
      saveState();
      renderHistory();
    });

    const syncSettings = () => {
      if (els.modelSelect) state.settings.model = els.modelSelect.value;
      if (els.modeSelect) state.settings.mode = els.modeSelect.value;
      if (els.outputFormatSelect) state.settings.outputFormat = els.outputFormatSelect.value;
      if (els.personalModeToggle) state.settings.personalMode = els.personalModeToggle.checked;
      if (els.webSearchToggle) state.settings.webSearch = els.webSearchToggle.checked;
      if (els.saveFileToggle) state.settings.saveFile = els.saveFileToggle.checked;
      if (els.voiceReplyToggle) state.settings.voiceReply = els.voiceReplyToggle.checked;
      saveState();
    };

    if (els.modelSelect) els.modelSelect.value = state.settings.model;
    if (els.modeSelect) els.modeSelect.value = state.settings.mode;
    if (els.outputFormatSelect) els.outputFormatSelect.value = state.settings.outputFormat;
    if (els.personalModeToggle) els.personalModeToggle.checked = state.settings.personalMode;
    if (els.webSearchToggle) els.webSearchToggle.checked = state.settings.webSearch;
    if (els.saveFileToggle) els.saveFileToggle.checked = state.settings.saveFile;
    if (els.voiceReplyToggle) els.voiceReplyToggle.checked = state.settings.voiceReply;

    for (const el of [
      els.modelSelect,
      els.modeSelect,
      els.outputFormatSelect,
      els.personalModeToggle,
      els.webSearchToggle,
      els.saveFileToggle,
      els.voiceReplyToggle,
    ]) {
      el?.addEventListener("change", syncSettings);
    }

    els.uploadInput?.addEventListener("change", (e) => {
      handleFileUpload(e.target.files);
      e.target.value = "";
    });

    els.imageBtn?.addEventListener("click", generateImage);
    els.musicBtn?.addEventListener("click", generateMusic);
    els.videoBtn?.addEventListener("click", generateVideo);
    els.bookBtn?.addEventListener("click", generateBook);
    els.adminRefreshBtn?.addEventListener("click", loadAdminUsers);

    els.liveToggleBtn?.addEventListener("click", () => {
      if (state.liveActive) stopLiveSession();
      else startLiveSession();
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    cacheElements();
    bindEvents();
    renderHistory();
    renderFileList();
    updateAuthUI();
    if (!state.token) {
      openAuthModal(true);
    } else {
      refreshMe();
    }
  });
})();
