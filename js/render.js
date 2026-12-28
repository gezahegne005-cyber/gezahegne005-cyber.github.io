function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatInline(text = "") {
  let out = escapeHtml(text);
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  return out;
}

export function renderMarkdown(markdown = "") {
  const src = String(markdown || "");
  const parts = src.split(/(```[\s\S]*?```)/g);

  return parts
    .map((part) => {
      if (part.startsWith("```")) {
        const match = part.match(/^```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```$/);
        const lang = match?.[1] ? ` data-lang="${escapeHtml(match[1])}"` : "";
        const code = escapeHtml(match?.[2] ?? part.slice(3, -3));
        return `<pre><code${lang}>${code}</code></pre>`;
      }

      const blocks = part.split(/\n{2,}/).filter((b) => b.trim());
      return blocks
        .map((block) => {
          const lines = block.split("\n");
          if (lines.every((l) => /^[-*]\s+/.test(l.trim()))) {
            const items = lines
              .map((l) => `<li>${formatInline(l.trim().replace(/^[-*]\s+/, ""))}</li>`)
              .join("");
            return `<ul>${items}</ul>`;
          }
          const headingMatch = block.trim().match(/^(#{1,4})\s+(.+)$/);
          if (headingMatch) {
            const level = headingMatch[1].length;
            return `<h${level}>${formatInline(headingMatch[2])}</h${level}>`;
          }
          return `<p>${block.split("\n").map(formatInline).join("<br>")}</p>`;
        })
        .join("");
    })
    .join("");
}

export function typesetMath(container) {
  if (!container) return;
  if (window.renderMathInElement) {
    window.renderMathInElement(container, {
      delimiters: [
        { left: "$$", right: "$$", display: true },
        { left: "$", right: "$", display: false },
      ],
      throwOnError: false,
    });
  } else if (window.MathJax?.typesetPromise) {
    window.MathJax.typesetPromise([container]).catch(() => {});
  }
}

export function renderSessionList(container, sessions, activeId, onSelect) {
  if (!container) return;
  container.innerHTML = "";
  for (const s of sessions) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `session-item${s.id === activeId ? " active" : ""}`;
    btn.textContent = s.title || "New chat";
    btn.addEventListener("click", () => onSelect?.(s.id));
    container.appendChild(btn);
  }
}

export function renderMessages(container, messages = [], onSpeak) {
  if (!container) return;
  container.innerHTML = "";

  for (const msg of messages) {
    const el = document.createElement("article");
    el.className = `message ${msg.role === "user" ? "user" : "assistant"}`;

    const body = document.createElement("div");
    body.className = "message-body";
    body.innerHTML =
      msg.role === "user"
        ? `<p>${escapeHtml(msg.content || "").replace(/\n/g, "<br>")}</p>`
        : renderMarkdown(msg.content || "");
    el.appendChild(body);

    if (msg.role !== "user" && msg.content) {
      const actions = document.createElement("div");
      actions.className = "message-actions";
      const speakBtn = document.createElement("button");
      speakBtn.type = "button";
      speakBtn.textContent = "Speak";
      speakBtn.addEventListener("click", () => onSpeak?.(msg.content));
      actions.appendChild(speakBtn);
      el.appendChild(actions);
    }

    container.appendChild(el);
  }

  typesetMath(container);
  container.scrollTop = container.scrollHeight;
}
