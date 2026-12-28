import { BACKEND_URL, BINARY_UPLOAD_EXTS, ENGINE_PROFILE } from "./config.js";
import { apiFetch, authApi, getToken, setToken } from "./api.js";
import {
  createSession,
  deriveTitle,
  exportSession,
  getPrefs,
  loadState,
  saveState,
} from "./state.js";
import { createVoiceController } from "./voice.js";
import { renderMessages, renderSessionList } from "./render.js";

const dom = {
  sidebar: document.getElementById("sidebar"),
  sessionList: document.getElementById("sessionList"),
  chatScroll: document.getElementById("chatScroll"),
  promptInput: document.getElementById("promptInput"),
  sendBtn: document.getElementById("sendBtn"),
  newChatBtn: document.getElementById("newChatBtn"),
  micBtn: document.getElementById("micBtn"),
  stopVoiceBtn: document.getElementById("stopVoiceBtn"),
  liveStatus: document.getElementById("liveStatus"),
  voicePopover: document.getElementById("voicePopover"),
  voiceMenuBtn: document.getElementById("voiceMenuBtn"),
  autoSpeakToggle: document.getElementById("autoSpeakToggle"),
  voiceLangSelect: document.getElementById("voiceLangSelect"),
  voiceRateInput: document.getElementById("voiceRateInput"),
  fileInput: document.getElementById("fileInput"),
  exportMdBtn: document.getElementById("exportMdBtn"),
  exportJsonBtn: document.getElementById("exportJsonBtn"),
};

let state = loadState();
let prefs = getPrefs();
let isStreaming = false;
let currentUser = null;

const voice = createVoiceController({
  onTranscript(text) {
    if (!dom.promptInput) return;
    dom.promptInput.value = dom.promptInput.value
      ? `${dom.promptInput.value} ${text}`
      : text;
    sendMessage();
  },
  onStatusChange(status) {
    if (!dom.liveStatus) return;
    dom.liveStatus.textContent = `Voice: ${status}`;
    dom.liveStatus.classList.toggle("active", status === "listening" || status === "speaking");
  },
});

function getActiveSession() {
  return (
    state.sessions.find((s) => s.id === state.activeId) || state.sessions[0]
  );
}

function syncUi() {
  const active = getActiveSession();
  renderSessionList(dom.sessionList, state.sessions, active?.id, (id) => {
    state.activeId = id;
    saveState(state);
    syncUi();
  });
  renderMessages(dom.chatScroll, active?.messages || [], (text) => {
    voice.speak(text);
  });
}

function startNewChat() {
  const session = createSession();
  state.sessions.unshift(session);
  state.activeId = session.id;
  saveState(state);
  syncUi();
}

async function sendMessage() {
  const text = dom.promptInput?.value?.trim();
  if (!text || isStreaming) return;

  const session = getActiveSession();
  session.messages.push({ role: "user", content: text });
  if (session.title === "New chat") {
    session.title = deriveTitle(session.messages);
  }
  const assistantMsg = { role: "assistant", content: "" };
  session.messages.push(assistantMsg);

  dom.promptInput.value = "";
  saveState(state);
  syncUi();

  isStreaming = true;
  try {
    const payload = {
      profile: ENGINE_PROFILE,
      personal_mode: prefs.personalMode,
      web_search: prefs.webSearch,
      role: prefs.role,
      messages: session.messages.slice(0, -1),
    };

    const res = await fetch(`${BACKEND_URL}/chat/stream`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok || !res.body) {
      const fallback = await apiFetch("/chat", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      assistantMsg.content = fallback?.reply || fallback?.response || String(fallback || "");
    } else {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        assistantMsg.content += decoder.decode(value, { stream: true });
        syncUi();
      }
    }

    saveState(state);
    syncUi();
    voice.speak(assistantMsg.content);
  } catch (err) {
    assistantMsg.content = `Error: ${err?.message || "Failed to reach backend."}`;
    saveState(state);
    syncUi();
  } finally {
    isStreaming = false;
  }
}

function handleFiles(files) {
  if (!files?.length || !dom.promptInput) return;
  const names = [];
  for (const file of files) {
    const lower = file.name.toLowerCase();
    const isBinary = [...BINARY_UPLOAD_EXTS].some((ext) => lower.endsWith(ext));
    names.push(isBinary ? `${file.name} (binary)` : file.name);
  }
  dom.promptInput.value = `${dom.promptInput.value}\n[Attached: ${names.join(", ")}]`.trim();
}

async function initAuth() {
  if (!getToken()) return;
  try {
    currentUser = await authApi.me();
  } catch {
    setToken("");
    currentUser = null;
  }
}

function bindEvents() {
  dom.sendBtn?.addEventListener("click", sendMessage);
  dom.newChatBtn?.addEventListener("click", startNewChat);

  dom.promptInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  dom.micBtn?.addEventListener("click", () => {
    if (voice.isListening()) voice.stopListening();
    else voice.startListening();
  });

  dom.stopVoiceBtn?.addEventListener("click", () => {
    voice.stopListening();
    voice.stopSpeaking();
  });

  voice.bindPopover(dom.voicePopover, dom.voiceMenuBtn);

  if (dom.autoSpeakToggle) {
    dom.autoSpeakToggle.checked = prefs.voice.autoSpeak;
    dom.autoSpeakToggle.addEventListener("change", () => {
      voice.updatePrefs({ autoSpeak: dom.autoSpeakToggle.checked });
    });
  }

  if (dom.voiceLangSelect) {
    dom.voiceLangSelect.value = prefs.voice.lang;
    dom.voiceLangSelect.addEventListener("change", () => {
      voice.updatePrefs({ lang: dom.voiceLangSelect.value });
    });
  }

  if (dom.voiceRateInput) {
    dom.voiceRateInput.value = String(prefs.voice.rate);
    dom.voiceRateInput.addEventListener("change", () => {
      voice.updatePrefs({ rate: Number(dom.voiceRateInput.value) || 1.0 });
    });
  }

  dom.fileInput?.addEventListener("change", (e) => handleFiles(e.target.files));
  dom.exportMdBtn?.addEventListener("click", () => exportSession(getActiveSession(), "md"));
  dom.exportJsonBtn?.addEventListener("click", () => exportSession(getActiveSession(), "json"));
}

bindEvents();
syncUi();
initAuth();
