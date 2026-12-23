// VidVocab Content Script v1.2.0
// Listens to videos WITH or WITHOUT visible subtitles:
// 1. YouTube hidden timedtext transcript sync (works even with CC OFF)
// 2. HTML5 <video> hidden textTracks (works even with CC OFF)
// 3. Visible Caption DOM observer (YouTube, Udemy, Coursera, Video.js, etc.)
// 4. Auto Speech-to-Text fallback when a video has no caption tracks at all
// 5. Double-click any word on a page for instant lookup

(function () {
  if (window.__VIDVOCAB_LOADED__) return;
  window.__VIDVOCAB_LOADED__ = true;

  let settings = {
    autoDetectCaptions: true,
    autoSpeechFallback: true,
    showSidePopup: true,
    autoSaveToDictionary: true,
    minWordLength: 5,
    popupDurationSec: 9,
  };

  const recentTriggered = new Map(); // word -> timestamp
  const WORD_COOLDOWN_MS = 120000;
  let lastCaptionText = "";

  // YouTube background transcript state
  let ytCues = []; // [{ startMs, endMs, text }]
  let ytHasTranscript = false;
  let lastYtCueIndex = -1;

  // Load initial settings
  chrome.runtime.sendMessage({ type: "GET_STATE" }, (res) => {
    if (chrome.runtime.lastError) return;
    if (res && res.settings) {
      settings = { ...settings, ...res.settings };
    }
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === "SETTINGS_UPDATED" && msg.settings) {
      settings = { ...settings, ...msg.settings };
      sendResponse({ ok: true });
    } else if (msg.type === "SHOW_SIDE_POPUP" && msg.entry) {
      showSidePopup(msg.entry, Boolean(msg.saved));
      sendResponse({ ok: true });
    } else if (msg.type === "TOGGLE_SPEECH_LISTEN") {
      const active = toggleSpeechRecognition(msg.enable, true);
      sendResponse({ ok: true, active });
    } else if (msg.type === "GET_LISTENER_STATUS") {
      sendResponse({
        ok: true,
        ytHasTranscript,
        speechActive,
      });
    }
  });

  // ---------- Shadow DOM Floating Side Popup ----------
  let hostEl = null;
  let shadowRoot = null;
  let hideTimer = null;
  let isHovering = false;

  function ensurePopupHost() {
    if (hostEl && document.body.contains(hostEl)) return shadowRoot;
    hostEl = document.createElement("div");
    hostEl.id = "vidvocab-side-popup-host";
    hostEl.style.cssText =
      "position:fixed;top:84px;right:18px;z-index:2147483647;pointer-events:none;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;";
    shadowRoot = hostEl.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = `
      .vv-card {
        width: 325px;
        max-width: calc(100vw - 32px);
        background: rgba(18, 22, 34, 0.96);
        color: #f8fafc;
        border: 1px solid rgba(148, 163, 184, 0.25);
        border-radius: 14px;
        box-shadow: 0 16px 40px rgba(0, 0, 0, 0.45);
        backdrop-filter: blur(12px);
        padding: 14px 16px;
        pointer-events: auto;
        transform: translateX(360px);
        opacity: 0;
        transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease;
      }
      .vv-card.vv-visible { transform: translateX(0); opacity: 1; }
      .vv-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
      .vv-badge {
        font-size: 10px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase;
        color: #93c5fd; background: rgba(59, 130, 246, 0.16); padding: 3px 8px; border-radius: 999px;
      }
      .vv-close {
        background: transparent; border: none; color: #94a3b8; font-size: 18px; line-height: 1;
        cursor: pointer; padding: 2px 6px; border-radius: 6px;
      }
      .vv-close:hover { color: #fff; background: rgba(255,255,255,0.1); }
      .vv-word-row { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
      .vv-word { font-size: 20px; font-weight: 700; color: #ffffff; text-transform: capitalize; }
      .vv-phonetic { font-size: 12px; color: #94a3b8; }
      .vv-pos {
        font-size: 11px; font-style: italic; color: #cbd5e1;
        background: rgba(255,255,255,0.08); padding: 1px 7px; border-radius: 6px;
      }
      .vv-speak {
        margin-left: auto; background: rgba(255,255,255,0.08); border: none; color: #e2e8f0;
        cursor: pointer; border-radius: 6px; padding: 4px 7px; font-size: 12px;
      }
      .vv-speak:hover { background: rgba(255,255,255,0.18); }
      .vv-section { margin-top: 8px; padding: 9px 11px; border-radius: 10px; background: rgba(255, 255, 255, 0.05); }
      .vv-label {
        font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em;
        color: #94a3b8; margin-bottom: 3px;
      }
      .vv-eng { font-size: 13.5px; line-height: 1.45; color: #f1f5f9; }
      .vv-te-box { background: rgba(16, 185, 129, 0.12); border: 1px solid rgba(16, 185, 129, 0.25); }
      .vv-te { font-size: 15px; font-weight: 600; line-height: 1.45; color: #6ee7b7; }
      .vv-footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 10px; }
      .vv-btn {
        font-size: 11.5px; font-weight: 600; padding: 6px 10px; border-radius: 8px;
        border: 1px solid rgba(148, 163, 184, 0.25); background: rgba(255, 255, 255, 0.06);
        color: #e2e8f0; cursor: pointer;
      }
      .vv-btn:hover { background: rgba(255, 255, 255, 0.14); }
      .vv-btn-primary { background: #2563eb; border-color: #3b82f6; color: #fff; }
      .vv-btn-primary:hover { background: #1d4ed8; }
      .vv-saved-note { font-size: 11px; color: #93c5fd; }
    `;
    shadowRoot.appendChild(style);

    const container = document.createElement("div");
    container.id = "vv-container";
    shadowRoot.appendChild(container);

    (document.body || document.documentElement).appendChild(hostEl);
    return shadowRoot;
  }

  function showSidePopup(entry, saved) {
    if (!settings.showSidePopup) return;
    const root = ensurePopupHost();
    const container = root.getElementById("vv-container");
    if (!container) return;

    clearTimeout(hideTimer);

    const card = document.createElement("div");
    card.className = "vv-card";
    card.innerHTML = `
      <div class="vv-header">
        <span class="vv-badge">VidVocab • Meaning</span>
        <button class="vv-close" title="Close">×</button>
      </div>
      <div class="vv-word-row">
        <span class="vv-word"></span>
        <span class="vv-phonetic"></span>
        <span class="vv-pos"></span>
        <button class="vv-speak" title="Pronounce word">🔊</button>
      </div>
      <div class="vv-section">
        <div class="vv-label">Simple English</div>
        <div class="vv-eng"></div>
      </div>
      <div class="vv-section vv-te-box">
        <div class="vv-label">Telugu (తెలుగు)</div>
        <div class="vv-te"></div>
      </div>
      <div class="vv-footer">
        <span class="vv-saved-note">${saved ? "✓ Saved to Dictionary" : "Not saved"}</span>
        <div style="display:flex;gap:6px;">
          <button class="vv-btn vv-known-btn" title="Don't show this word again">Known</button>
          <button class="vv-btn vv-btn-primary vv-panel-btn">Dictionary</button>
        </div>
      </div>
    `;

    card.querySelector(".vv-word").textContent = entry.word;
    card.querySelector(".vv-phonetic").textContent = entry.phonetic || "";
    const posEl = card.querySelector(".vv-pos");
    if (entry.partOfSpeech) {
      posEl.textContent = entry.partOfSpeech;
    } else {
      posEl.style.display = "none";
    }
    card.querySelector(".vv-eng").textContent = entry.simpleEnglish;
    card.querySelector(".vv-te").textContent = entry.teluguMeaning;

    const dismiss = () => {
      card.classList.remove("vv-visible");
      setTimeout(() => {
        if (card.parentNode) card.remove();
      }, 260);
    };

    card.querySelector(".vv-close").addEventListener("click", dismiss);
    card.querySelector(".vv-speak").addEventListener("click", () => {
      if ("speechSynthesis" in window) {
        const utter = new SpeechSynthesisUtterance(entry.word);
        utter.lang = "en-US";
        window.speechSynthesis.speak(utter);
      }
    });
    card.querySelector(".vv-known-btn").addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "MARK_KNOWN", word: entry.word });
      dismiss();
    });
    card.querySelector(".vv-panel-btn").addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "OPEN_SIDE_PANEL" });
    });

    card.addEventListener("mouseenter", () => {
      isHovering = true;
      clearTimeout(hideTimer);
    });
    card.addEventListener("mouseleave", () => {
      isHovering = false;
      scheduleHide(dismiss);
    });

    container.innerHTML = "";
    container.appendChild(card);

    requestAnimationFrame(() => {
      card.classList.add("vv-visible");
    });

    scheduleHide(dismiss);
  }

  function scheduleHide(dismissFn) {
    clearTimeout(hideTimer);
    const ms = Math.max(3, Number(settings.popupDurationSec) || 9) * 1000;
    hideTimer = setTimeout(() => {
      if (!isHovering) dismissFn();
    }, ms);
  }

  // ---------- Word Processing ----------
  function processTranscriptText(text, force = false) {
    if (!text || (!settings.autoDetectCaptions && !force)) return;
    const normalized = text.replace(/\s+/g, " ").trim();
    if (!normalized || (!force && normalized === lastCaptionText)) return;
    lastCaptionText = normalized;

    const tokens = normalized.match(/[A-Za-z]{2,}/g);
    if (!tokens) return;

    const now = Date.now();
    const minLen = Number(settings.minWordLength) || 5;

    for (const raw of tokens) {
      const word = raw.toLowerCase();
      if (!force && word.length < minLen) continue;
      if (!force && window.VIDVOCAB_WORDS && !window.VIDVOCAB_WORDS.isDifficultWord(word)) {
        continue;
      }

      const lastTime = recentTriggered.get(word);
      if (!force && lastTime && now - lastTime < WORD_COOLDOWN_MS) {
        continue;
      }

      recentTriggered.set(word, now);

      chrome.runtime.sendMessage(
        {
          type: "LOOKUP_WORD",
          word,
          force,
          sourceTitle: document.title,
          sourceUrl: location.href,
        },
        (res) => {
          if (chrome.runtime.lastError) return;
          if (res && res.ok && res.entry) {
            showSidePopup(res.entry, res.saved);
          }
        }
      );

      // Process at most 1 new high-level word per caption cue to avoid flooding
      if (!force) break;
    }
  }

  // ---------- 1. YouTube Silent Transcript Sync (Works WITH or WITHOUT CC) ----------
  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    if (event.data?.type === "VIDVOCAB_YT_RESET") {
      ytCues = [];
      ytHasTranscript = false;
      lastYtCueIndex = -1;
      lastCaptionText = "";
      return;
    }
    if (event.data?.type !== "VIDVOCAB_YT_CUES") return;
    const { cues } = event.data;
    ytCues = Array.isArray(cues) ? cues : [];
    ytHasTranscript = ytCues.length > 0;
    lastYtCueIndex = -1;

    if (ytHasTranscript && speechActive) {
      toggleSpeechRecognition(false);
    }
  });

  function syncYouTubeCue(currentTimeSec) {
    if (!ytHasTranscript || !settings.autoDetectCaptions || ytCues.length === 0) return;
    const ms = currentTimeSec * 1000;

    // Fast check around last index
    for (let i = Math.max(0, lastYtCueIndex); i < ytCues.length; i++) {
      const cue = ytCues[i];
      if (ms >= cue.startMs && ms <= cue.endMs) {
        if (i !== lastYtCueIndex) {
          lastYtCueIndex = i;
          processTranscriptText(cue.text);
        }
        return;
      }
      if (cue.startMs > ms) break;
    }

    // Fallback binary/linear scan if user scrubbed backward
    for (let i = 0; i < ytCues.length; i++) {
      const cue = ytCues[i];
      if (ms >= cue.startMs && ms <= cue.endMs) {
        if (i !== lastYtCueIndex) {
          lastYtCueIndex = i;
          processTranscriptText(cue.text);
        }
        return;
      }
    }
  }

  // ---------- 2. Caption DOM Observer (when CC is ON in any player) ----------
  const CAPTION_SELECTORS = [
    ".ytp-caption-segment",
    ".captions-text",
    ".vjs-text-track-display",
    '[data-purpose="captions-cue-text"]',
    ".rc-Captions",
    '[class*="caption-text"]',
    '[class*="subtitle-text"]',
  ];

  let captionDebounce = null;
  function checkCaptionNodes() {
    if (!settings.autoDetectCaptions || ytHasTranscript) return;
    for (const sel of CAPTION_SELECTORS) {
      const nodes = document.querySelectorAll(sel);
      if (nodes.length > 0) {
        const combined = Array.from(nodes)
          .map((n) => n.textContent || "")
          .join(" ")
          .trim();
        if (combined) {
          processTranscriptText(combined);
          return;
        }
      }
    }
  }

  const domObserver = new MutationObserver(() => {
    if (!settings.autoDetectCaptions || ytHasTranscript) return;
    clearTimeout(captionDebounce);
    captionDebounce = setTimeout(checkCaptionNodes, 180);
  });

  if (document.body) {
    domObserver.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }

  // ---------- 3. HTML5 <video> Hook (Hidden TextTracks + TimeSync + Auto Speech Fallback) ----------
  const hookedVideos = new WeakSet();

  function hasUsableTextTracks(video) {
    if (!video?.textTracks) return false;
    for (let i = 0; i < video.textTracks.length; i++) {
      const t = video.textTracks[i];
      if (t.kind === "subtitles" || t.kind === "captions") return true;
    }
    return false;
  }

  function hookVideoElement(video) {
    if (!video || hookedVideos.has(video)) return;
    hookedVideos.add(video);

    const attachTracks = () => {
      if (!video.textTracks) return;
      for (let i = 0; i < video.textTracks.length; i++) {
        const track = video.textTracks[i];
        // Enable disabled subtitle/caption tracks in "hidden" mode so cues fire even with CC OFF
        if (
          (track.kind === "subtitles" || track.kind === "captions") &&
          track.mode === "disabled" &&
          (!track.language || track.language.toLowerCase().startsWith("en"))
        ) {
          track.mode = "hidden";
        }
        if (track.__vvHooked) continue;
        track.__vvHooked = true;
        track.addEventListener("cuechange", () => {
          if (!settings.autoDetectCaptions) return;
          const cues = track.activeCues;
          if (cues && cues.length > 0) {
            const text = Array.from(cues)
              .map((c) => c.text || "")
              .join(" ");
            processTranscriptText(text);
          }
        });
      }
    };

    attachTracks();
    if (video.textTracks) {
      video.textTracks.addEventListener("addtrack", attachTracks);
    }

    // Sync YouTube transcript on video playback
    video.addEventListener("timeupdate", () => {
      syncYouTubeCue(video.currentTime);
    });

    // If video plays, request YouTube transcript if needed, and fallback to speech if no captions
    video.addEventListener("play", () => {
      if (location.hostname.includes("youtube.com") && !ytHasTranscript) {
        window.postMessage({ type: "VIDVOCAB_REQUEST_YT_TRACKS" }, "*");
      }
      if (!settings.autoDetectCaptions || !settings.autoSpeechFallback) return;
      setTimeout(() => {
        if (video.paused) return;
        const hasCaptions = ytHasTranscript || hasUsableTextTracks(video);
        if (!hasCaptions && !speechActive) {
          toggleSpeechRecognition(true);
        }
      }, 2500);
    });

    video.addEventListener("pause", () => {
      if (speechActive && autoStartedSpeech) {
        toggleSpeechRecognition(false);
      }
    });
  }

  function scanVideos() {
    document.querySelectorAll("video").forEach(hookVideoElement);
  }
  scanVideos();
  setInterval(scanVideos, 4000);

  // ---------- 4. Double-Click Word Lookup ----------
  document.addEventListener("dblclick", () => {
    const selected = window.getSelection()?.toString().trim();
    if (selected && /^[A-Za-z-]{3,30}$/.test(selected)) {
      processTranscriptText(selected, true);
    }
  });

  // ---------- 5. Live Speech Recognition (for videos without any subtitles) ----------
  let recognition = null;
  let speechActive = false;
  let autoStartedSpeech = false;

  function toggleSpeechRecognition(enable, isManual = false) {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return false;

    if (enable && !speechActive) {
      recognition = new SpeechRec();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = "en-US";
      recognition.onresult = (event) => {
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          if (res && res[0] && res[0].transcript) {
            // Process final results, or interim words once they have spaces after them
            const transcript = res[0].transcript;
            if (res.isFinal) {
              processTranscriptText(transcript);
            } else {
              const parts = transcript.trim().split(/\s+/);
              if (parts.length > 1) {
                parts.pop(); // exclude the currently-being-spoken trailing word
                processTranscriptText(parts.join(" "));
              }
            }
          }
        }
      };
      recognition.onerror = () => {
        speechActive = false;
        autoStartedSpeech = false;
      };
      recognition.onend = () => {
        if (speechActive && recognition) {
          try {
            recognition.start();
          } catch (_) {}
        }
      };
      try {
        recognition.start();
        speechActive = true;
        autoStartedSpeech = !isManual;
      } catch (_) {
        speechActive = false;
        autoStartedSpeech = false;
      }
    } else if (!enable && speechActive && recognition) {
      speechActive = false;
      autoStartedSpeech = false;
      try {
        recognition.stop();
      } catch (_) {}
      recognition = null;
    }
    return speechActive;
  }
})();
