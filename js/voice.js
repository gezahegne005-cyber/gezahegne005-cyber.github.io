import { DEFAULT_VOICE_PREFS } from "./config.js";

export function cleanTextForSpeech(text = "") {
  return String(text)
    .replace(/```[\s\S]*?```/g, " Code block omitted. ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\$\$[\s\S]*?\$\$/g, " math expression ")
    .replace(/\$([^$\n]+)\$/g, "$1")
    .replace(/[#*_~>-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function createVoiceController({ onTranscript, onStatusChange } = {}) {
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition || null;
  const synthesis = window.speechSynthesis || null;

  let recognition = null;
  let listening = false;
  let prefs = { ...DEFAULT_VOICE_PREFS };

  function setStatus(status) {
    onStatusChange?.(status);
  }

  function stopSpeaking() {
    if (synthesis?.speaking) {
      synthesis.cancel();
    }
  }

  function speak(text) {
    if (!synthesis || !prefs.autoSpeak) return;
    const cleaned = cleanTextForSpeech(text);
    if (!cleaned) return;
    stopSpeaking();

    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = prefs.lang || DEFAULT_VOICE_PREFS.lang;
    utterance.rate = Number(prefs.rate) || DEFAULT_VOICE_PREFS.rate;
    utterance.onstart = () => setStatus("speaking");
    utterance.onend = () => setStatus(listening ? "listening" : "idle");
    utterance.onerror = () => setStatus(listening ? "listening" : "idle");
    synthesis.speak(utterance);
  }

  function startListening() {
    if (!SpeechRecognition) {
      setStatus("unsupported");
      return false;
    }
    stopSpeaking();
    if (!recognition) {
      recognition = new SpeechRecognition();
      recognition.interimResults = true;
      recognition.continuous = true;
      recognition.onresult = (event) => {
        // Barge-in: stop TTS as soon as user starts speaking
        stopSpeaking();
        let finalText = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          if (event.results[i].isFinal) {
            finalText += event.results[i][0].transcript;
          }
        }
        if (finalText.trim()) {
          onTranscript?.(finalText.trim());
        }
      };
      recognition.onerror = () => {
        listening = false;
        setStatus("error");
      };
      recognition.onend = () => {
        listening = false;
        setStatus("idle");
      };
    }

    recognition.lang = prefs.lang || DEFAULT_VOICE_PREFS.lang;
    recognition.start();
    listening = true;
    setStatus("listening");
    return true;
  }

  function stopListening() {
    listening = false;
    if (recognition) {
      try {
        recognition.stop();
      } catch {
        // Ignore already-stopped errors
      }
    }
    setStatus("idle");
  }

  function updatePrefs(nextPrefs = {}) {
    prefs = { ...prefs, ...nextPrefs };
    try {
      localStorage.setItem("gezehegn_voice_lang", prefs.lang);
      localStorage.setItem("gezehegn_voice_rate", String(prefs.rate));
    } catch {
      // Ignore storage errors
    }
  }

  function bindPopover(popoverEl, triggerEl) {
    if (!popoverEl || !triggerEl) return () => {};
    const toggle = (e) => {
      e.stopPropagation();
      popoverEl.classList.toggle("open");
    };
    const outsideClick = (e) => {
      if (!popoverEl.contains(e.target) && !triggerEl.contains(e.target)) {
        popoverEl.classList.remove("open");
      }
    };
    triggerEl.addEventListener("click", toggle);
    document.addEventListener("click", outsideClick);
    return () => {
      triggerEl.removeEventListener("click", toggle);
      document.removeEventListener("click", outsideClick);
    };
  }

  return {
    isSupported: Boolean(SpeechRecognition),
    isListening: () => listening,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
    updatePrefs,
    bindPopover,
  };
}
