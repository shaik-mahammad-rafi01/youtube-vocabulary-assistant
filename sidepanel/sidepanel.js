// VidVocab Side Panel Script

let state = {
  settings: {},
  dictionary: {},
  knownWords: [],
  recentWords: [],
};

let speechActive = false;

const liveListEl = document.getElementById("liveList");
const dictListEl = document.getElementById("dictList");
const knownListEl = document.getElementById("knownList");
const dictCountBadge = document.getElementById("dictCountBadge");
const dictFilterInput = document.getElementById("dictFilterInput");
const manualWordInput = document.getElementById("manualWordInput");
const searchForm = document.getElementById("searchForm");
const speechToggleBtn = document.getElementById("speechToggleBtn");

// Tabs switching
document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add("active");
  });
});

function speakWord(word) {
  if ("speechSynthesis" in window) {
    const utter = new SpeechSynthesisUtterance(word);
    utter.lang = "en-US";
    window.speechSynthesis.speak(utter);
  }
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function createWordCard(entry, mode = "live") {
  const isSaved = Boolean(state.dictionary[entry.word]);
  const card = document.createElement("div");
  card.className = "word-card";

  const dateText = entry.savedAt
    ? new Date(entry.savedAt).toLocaleDateString()
    : entry.lastSeenAt
    ? new Date(entry.lastSeenAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : "";

  card.innerHTML = `
    <div class="word-top">
      <span class="word-title">${escapeHtml(entry.word)}</span>
      ${entry.phonetic ? `<span class="word-phonetic">${escapeHtml(entry.phonetic)}</span>` : ""}
      ${entry.partOfSpeech ? `<span class="word-pos">${escapeHtml(entry.partOfSpeech)}</span>` : ""}
      <button class="icon-btn speak-btn" title="Pronounce">🔊</button>
    </div>
    <div class="meaning-box">
      <div class="meaning-label">Simple English</div>
      <div class="meaning-text">${escapeHtml(entry.simpleEnglish)}</div>
    </div>
    <div class="meaning-box meaning-te">
      <div class="meaning-label">Telugu (తెలుగు)</div>
      <div class="meaning-text">${escapeHtml(entry.teluguMeaning)}</div>
    </div>
    <div class="card-actions">
      <span>${escapeHtml(dateText)}${entry.lookupCount > 1 ? ` • Seen ${entry.lookupCount}×` : ""}</span>
      <div class="card-btns">
        ${
          mode === "live"
            ? `<button class="mini-btn save-btn">${isSaved ? "✓ Saved" : "Save"}</button>
               <button class="mini-btn known-btn">Known</button>`
            : `<button class="mini-btn danger delete-btn">Remove</button>`
        }
      </div>
    </div>
  `;

  card.querySelector(".speak-btn").addEventListener("click", () => speakWord(entry.word));

  if (mode === "live") {
    const saveBtn = card.querySelector(".save-btn");
    saveBtn.addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "SAVE_WORD", entry }, (res) => {
        if (res?.ok) {
          state.dictionary = res.dictionary;
          saveBtn.textContent = "✓ Saved";
          renderDictionary();
        }
      });
    });

    card.querySelector(".known-btn").addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "MARK_KNOWN", word: entry.word }, (res) => {
        if (res?.ok) {
          state.knownWords = res.knownWords;
          renderKnownWords();
        }
      });
    });
  } else {
    card.querySelector(".delete-btn").addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "DELETE_WORD", word: entry.word }, (res) => {
        if (res?.ok) {
          state.dictionary = res.dictionary;
          renderDictionary();
          renderLive();
        }
      });
    });
  }

  return card;
}

function renderLive() {
  liveListEl.innerHTML = "";
  if (!state.recentWords || state.recentWords.length === 0) {
    liveListEl.innerHTML = `
      <div class="empty-state">
        No words detected yet.<br/>Play a video with captions (CC) or search a word above.
      </div>`;
    return;
  }
  state.recentWords.forEach((entry) => {
    liveListEl.appendChild(createWordCard(entry, "live"));
  });
}

function renderDictionary() {
  const words = Object.values(state.dictionary || {}).sort(
    (a, b) => (b.savedAt || 0) - (a.savedAt || 0)
  );
  dictCountBadge.textContent = `${words.length} saved`;

  const q = (dictFilterInput.value || "").trim().toLowerCase();
  const filtered = q
    ? words.filter(
        (w) =>
          w.word.toLowerCase().includes(q) ||
          (w.simpleEnglish || "").toLowerCase().includes(q) ||
          (w.teluguMeaning || "").includes(q)
      )
    : words;

  dictListEl.innerHTML = "";
  if (filtered.length === 0) {
    dictListEl.innerHTML = `
      <div class="empty-state">
        ${words.length === 0 ? "Your dictionary is empty." : "No matching words found."}
      </div>`;
    return;
  }
  filtered.forEach((entry) => {
    dictListEl.appendChild(createWordCard(entry, "dict"));
  });
}

function renderKnownWords() {
  knownListEl.innerHTML = "";
  if (!state.knownWords || state.knownWords.length === 0) {
    knownListEl.innerHTML = `<span class="hint">No known words added yet.</span>`;
    return;
  }
  state.knownWords.forEach((word) => {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.innerHTML = `${escapeHtml(word)} <button title="Restore word">×</button>`;
    chip.querySelector("button").addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "UNMARK_KNOWN", word }, (res) => {
        if (res?.ok) {
          state.knownWords = res.knownWords;
          renderKnownWords();
        }
      });
    });
    knownListEl.appendChild(chip);
  });
}

function renderSettings() {
  document.getElementById("optAutoDetect").checked = Boolean(state.settings.autoDetectCaptions);
  document.getElementById("optAutoSpeech").checked = state.settings.autoSpeechFallback !== false;
  document.getElementById("optSidePopup").checked = Boolean(state.settings.showSidePopup);
  document.getElementById("optAutoSave").checked = Boolean(state.settings.autoSaveToDictionary);
  document.getElementById("optMinLength").value = String(state.settings.minWordLength || 5);
}

function loadState() {
  chrome.runtime.sendMessage({ type: "GET_STATE" }, (res) => {
    if (chrome.runtime.lastError || !res || !res.ok) return;
    state = res;
    renderLive();
    renderDictionary();
    renderSettings();
    renderKnownWords();
  });
}

// Manual Lookup
searchForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const word = manualWordInput.value.trim();
  if (!word) return;
  const btn = document.getElementById("lookupBtn");
  btn.textContent = "...";
  btn.disabled = true;

  chrome.runtime.sendMessage({ type: "LOOKUP_WORD", word, force: true, save: true }, (res) => {
    btn.textContent = "Search";
    btn.disabled = false;
    if (res && res.ok) {
      manualWordInput.value = "";
      loadState();
      // Switch to Live tab to show result immediately
      document.querySelector('.tab[data-tab="live"]').click();
    } else {
      alert(res?.error || "Could not find meaning for that word.");
    }
  });
});

dictFilterInput.addEventListener("input", renderDictionary);

document.getElementById("clearRecentBtn").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "CLEAR_RECENT" }, () => {
    state.recentWords = [];
    renderLive();
  });
});

// Speech Listen toggle — runs directly in Side Panel extension context so it works on all sites
let panelRecognition = null;
const panelWordCooldown = new Map();
const speechStatusBar = document.getElementById("speechStatusBar");
const speechTranscriptPreview = document.getElementById("speechTranscriptPreview");

function setSpeechUI(active, message = "Listening to video audio...") {
  speechActive = active;
  speechToggleBtn.textContent = active
    ? "🎙️ Listen to Video: ON"
    : "🎙️ Listen to Video: OFF";
  speechToggleBtn.classList.toggle("active", active);
  speechStatusBar.style.display = active ? "flex" : "none";
  speechTranscriptPreview.textContent = message;
}

function processHeardText(text) {
  if (!text) return;
  const tokens = text.match(/[A-Za-z]{2,}/g);
  if (!tokens) return;
  const now = Date.now();
  const minLen = Number(state.settings?.minWordLength) || 5;

  for (const raw of tokens) {
    const word = raw.toLowerCase();
    if (word.length < minLen) continue;
    if (window.VIDVOCAB_WORDS && !window.VIDVOCAB_WORDS.isDifficultWord(word)) {
      continue;
    }
    const lastSeen = panelWordCooldown.get(word);
    if (lastSeen && now - lastSeen < 120000) continue;
    panelWordCooldown.set(word, now);

    chrome.runtime.sendMessage({ type: "LOOKUP_WORD", word }, async (res) => {
      if (chrome.runtime.lastError) return;
      if (res && res.ok && res.entry) {
        loadState();
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab?.id) {
          chrome.tabs
            .sendMessage(tab.id, {
              type: "SHOW_SIDE_POPUP",
              entry: res.entry,
              saved: res.saved,
            })
            .catch(() => {});
        }
      }
    });
    break;
  }
}

speechToggleBtn.addEventListener("click", () => {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    alert("Speech Recognition is not supported in this browser.");
    return;
  }

  if (speechActive && panelRecognition) {
    speechActive = false;
    try {
      panelRecognition.stop();
    } catch (_) {}
    panelRecognition = null;
    setSpeechUI(false);
    return;
  }

  panelRecognition = new SpeechRec();
  panelRecognition.continuous = true;
  panelRecognition.interimResults = true;
  panelRecognition.lang = "en-US";

  panelRecognition.onstart = () => {
    setSpeechUI(true, "Listening to video audio...");
  };

  panelRecognition.onresult = (event) => {
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const res = event.results[i];
      if (res && res[0] && res[0].transcript) {
        const transcript = res[0].transcript.trim();
        speechTranscriptPreview.textContent = transcript.slice(-55);
        if (res.isFinal) {
          processHeardText(transcript);
        } else {
          const parts = transcript.split(/\s+/);
          if (parts.length > 1) {
            parts.pop();
            processHeardText(parts.join(" "));
          }
        }
      }
    }
  };

  panelRecognition.onerror = (ev) => {
    if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
      setSpeechUI(false);
      alert(
        "Microphone access was blocked. Please allow Microphone access for this extension in Chrome site settings, then click Listen to Video again."
      );
    } else if (ev.error !== "no-speech" && ev.error !== "aborted") {
      speechTranscriptPreview.textContent = `Audio error: ${ev.error}`;
    }
  };

  panelRecognition.onend = () => {
    if (speechActive && panelRecognition) {
      try {
        panelRecognition.start();
      } catch (_) {
        setSpeechUI(false);
      }
    }
  };

  try {
    panelRecognition.start();
    setSpeechUI(true, "Listening to video audio...");
  } catch (err) {
    setSpeechUI(false);
    alert("Could not start audio listener: " + err.message);
  }
});

// Settings updates
async function saveSettingsChange() {
  const updated = {
    autoDetectCaptions: document.getElementById("optAutoDetect").checked,
    autoSpeechFallback: document.getElementById("optAutoSpeech").checked,
    showSidePopup: document.getElementById("optSidePopup").checked,
    autoSaveToDictionary: document.getElementById("optAutoSave").checked,
    minWordLength: Number(document.getElementById("optMinLength").value) || 5,
  };
  chrome.runtime.sendMessage({ type: "UPDATE_SETTINGS", settings: updated }, async (res) => {
    if (res?.ok) {
      state.settings = res.settings;
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id) {
        chrome.tabs.sendMessage(tab.id, {
          type: "SETTINGS_UPDATED",
          settings: res.settings,
        }).catch(() => {});
      }
    }
  });
}

["optAutoDetect", "optAutoSpeech", "optSidePopup", "optAutoSave", "optMinLength"].forEach((id) => {
  document.getElementById(id).addEventListener("change", saveSettingsChange);
});

// Export CSV & JSON
function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

document.getElementById("exportCsvBtn").addEventListener("click", () => {
  const words = Object.values(state.dictionary || {});
  const header = "Word,PartOfSpeech,Phonetic,SimpleEnglish,TeluguMeaning,SavedAt\n";
  const rows = words
    .map((w) =>
      [
        w.word,
        w.partOfSpeech || "",
        w.phonetic || "",
        (w.simpleEnglish || "").replace(/"/g, '""'),
        (w.teluguMeaning || "").replace(/"/g, '""'),
        w.savedAt ? new Date(w.savedAt).toISOString() : "",
      ]
        .map((v) => `"${v}"`)
        .join(",")
    )
    .join("\n");
  downloadFile("vidvocab-dictionary.csv", "\uFEFF" + header + rows, "text/csv;charset=utf-8");
});

document.getElementById("exportJsonBtn").addEventListener("click", () => {
  const words = Object.values(state.dictionary || {});
  downloadFile(
    "vidvocab-dictionary.json",
    JSON.stringify(words, null, 2),
    "application/json"
  );
});

// Real-time updates when a word is detected while panel is open
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "WORD_DETECTED") {
    loadState();
  }
});

loadState();
