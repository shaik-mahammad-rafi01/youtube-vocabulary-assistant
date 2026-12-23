// VidVocab Background Service Worker (Manifest V3)

const DEFAULT_SETTINGS = {
  autoDetectCaptions: true,
  autoSpeechFallback: true,
  showSidePopup: true,
  autoSaveToDictionary: true,
  minWordLength: 5,
  popupDurationSec: 9,
};

// Enable opening the Side Panel when clicking the extension toolbar icon
chrome.runtime.onInstalled.addListener(async () => {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    try {
      await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
    } catch (e) {
      console.warn("sidePanel.setPanelBehavior error:", e);
    }
  }

  const stored = await chrome.storage.local.get(["settings", "dictionary", "knownWords", "wordCache", "recentWords"]);
  if (!stored.settings) {
    await chrome.storage.local.set({ settings: DEFAULT_SETTINGS });
  }
  if (!stored.dictionary) {
    await chrome.storage.local.set({ dictionary: {} });
  }
  if (!stored.knownWords) {
    await chrome.storage.local.set({ knownWords: [] });
  }
  if (!stored.wordCache) {
    await chrome.storage.local.set({ wordCache: {} });
  }
  if (!stored.recentWords) {
    await chrome.storage.local.set({ recentWords: [] });
  }
});

// Keep side panel behavior active on browser startup too
chrome.runtime.onStartup.addListener(async () => {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    try {
      await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
    } catch (e) {
      console.warn("sidePanel.setPanelBehavior startup error:", e);
    }
  }
});

// Simplify a dictionary definition into plain, easy-to-read English
function simplifyDefinition(def) {
  if (!def) return "";
  let cleaned = def.trim();
  // Remove parenthetical technical notes if they make it long
  if (cleaned.length > 90) {
    cleaned = cleaned.replace(/\s*\([^)]*\)/g, "").trim();
  }
  // Keep first sentence/clause if very long
  if (cleaned.length > 120) {
    const semi = cleaned.indexOf(";");
    if (semi > 25 && semi < 115) {
      cleaned = cleaned.slice(0, semi).trim();
    } else {
      cleaned = cleaned.slice(0, 117).trim() + "...";
    }
  }
  return cleaned;
}

function getCandidateLemmas(word) {
  const candidates = [word];
  const push = (w) => {
    if (w && w.length >= 3 && !candidates.includes(w)) candidates.push(w);
  };

  if (word.endsWith("ies") && word.length > 4) push(word.slice(0, -3) + "y");
  if (word.endsWith("ied") && word.length > 4) push(word.slice(0, -3) + "y");
  if (word.endsWith("ing") && word.length > 5) {
    const base = word.slice(0, -3);
    push(base);
    push(base + "e");
    if (base.length > 2 && base[base.length - 1] === base[base.length - 2]) {
      push(base.slice(0, -1));
    }
  }
  if (word.endsWith("ed") && word.length > 4) {
    const base = word.slice(0, -2);
    push(base);
    push(base + "e");
    if (base.length > 2 && base[base.length - 1] === base[base.length - 2]) {
      push(base.slice(0, -1));
    }
  }
  if (word.endsWith("ly") && word.length > 4) {
    push(word.slice(0, -2));
    if (word.endsWith("ily")) push(word.slice(0, -3) + "y");
  }
  if (word.endsWith("es") && word.length > 4) push(word.slice(0, -2));
  if (word.endsWith("s") && word.length > 3) push(word.slice(0, -1));

  return candidates;
}

async function fetchEnglishMeaningForSingle(word) {
  try {
    const res = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) return null;

    const entry = data[0];
    const phonetic =
      entry.phonetic ||
      (entry.phonetics && entry.phonetics.find((p) => p.text)?.text) ||
      "";

    let bestDef = "";
    let partOfSpeech = "";
    let example = "";

    if (Array.isArray(entry.meanings)) {
      for (const m of entry.meanings) {
        if (Array.isArray(m.definitions) && m.definitions.length > 0) {
          // Prefer a concise, clear definition (avoid overly cryptic 1-word circular defs)
          const nonTrivial = m.definitions.filter(
            (d) => d.definition && d.definition.length >= 12
          );
          const pool = nonTrivial.length > 0 ? nonTrivial : m.definitions;
          const sorted = [...pool].sort(
            (a, b) => (a.definition?.length || 999) - (b.definition?.length || 999)
          );
          const chosen = sorted[0];
          if (chosen && chosen.definition) {
            bestDef = simplifyDefinition(chosen.definition);
            partOfSpeech = m.partOfSpeech || "";
            example = chosen.example || "";
            break;
          }
        }
      }
    }

    if (!bestDef) return null;
    return {
      phonetic,
      partOfSpeech,
      simpleEnglish: bestDef,
      example,
    };
  } catch (err) {
    console.warn("English dictionary fetch failed:", err);
    return null;
  }
}

async function fetchEnglishMeaning(word) {
  const candidates = getCandidateLemmas(word);
  for (const candidate of candidates) {
    const result = await fetchEnglishMeaningForSingle(candidate);
    if (result) return result;
  }
  return null;
}

async function fetchTeluguMeaning(text) {
  // Primary: Google Translate free GTX endpoint
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=te&dt=t&q=${encodeURIComponent(
      text
    )}`;
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && Array.isArray(data[0])) {
        const translated = data[0]
          .map((item) => (Array.isArray(item) ? item[0] : ""))
          .join("")
          .trim();
        if (translated && translated.toLowerCase() !== text.toLowerCase()) {
          return translated;
        }
      }
    }
  } catch (err) {
    console.warn("Primary Telugu translation failed:", err);
  }

  // Fallback: MyMemory API
  try {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      text
    )}&langpair=en|te`;
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      const translated = data?.responseData?.translatedText?.trim();
      if (translated && translated.toLowerCase() !== text.toLowerCase()) {
        return translated;
      }
    }
  } catch (err) {
    console.warn("Fallback Telugu translation failed:", err);
  }

  return "";
}

async function lookupWordFull(rawWord, meta = {}) {
  const word = rawWord.toLowerCase().replace(/[^a-z-]/g, "").trim();
  if (!word || word.length < 2) {
    return { ok: false, error: "Invalid word" };
  }

  const stored = await chrome.storage.local.get([
    "settings",
    "wordCache",
    "knownWords",
    "dictionary",
    "recentWords",
  ]);

  const settings = { ...DEFAULT_SETTINGS, ...(stored.settings || {}) };
  const knownWords = new Set(stored.knownWords || []);

  if (!meta.force && knownWords.has(word)) {
    return { ok: false, skipped: true, reason: "known_word" };
  }

  const cache = stored.wordCache || {};
  let entry = cache[word];

  if (!entry) {
    const [eng, teWord] = await Promise.all([
      fetchEnglishMeaning(word),
      fetchTeluguMeaning(word),
    ]);

    if (!eng && !teWord) {
      return { ok: false, error: "Meaning not found" };
    }

    // If English definition exists, also get a simple Telugu explanation if word translation was empty
    let teluguMeaning = teWord;
    if (!teluguMeaning && eng?.simpleEnglish) {
      teluguMeaning = await fetchTeluguMeaning(eng.simpleEnglish);
    }

    entry = {
      word,
      phonetic: eng?.phonetic || "",
      partOfSpeech: eng?.partOfSpeech || "",
      simpleEnglish: eng?.simpleEnglish || `Meaning of "${word}"`,
      example: eng?.example || "",
      teluguMeaning: teluguMeaning || "తెలుగు అర్థం అందుబాటులో లేదు",
    };

    // Save to cache (cap cache at 500 entries)
    const cacheKeys = Object.keys(cache);
    if (cacheKeys.length >= 500) {
      delete cache[cacheKeys[0]];
    }
    cache[word] = entry;
    await chrome.storage.local.set({ wordCache: cache });
  }

  const enrichedEntry = {
    ...entry,
    sourceTitle: meta.sourceTitle || "",
    sourceUrl: meta.sourceUrl || "",
    lastSeenAt: Date.now(),
  };

  // Auto-save to personal dictionary if enabled
  const dictionary = stored.dictionary || {};
  if (settings.autoSaveToDictionary || meta.save) {
    const existing = dictionary[word];
    dictionary[word] = {
      ...enrichedEntry,
      savedAt: existing?.savedAt || Date.now(),
      lookupCount: (existing?.lookupCount || 0) + 1,
    };
    await chrome.storage.local.set({ dictionary });
  }

  // Update recentWords list (keep latest 30)
  const recentWords = (stored.recentWords || []).filter((w) => w.word !== word);
  recentWords.unshift(enrichedEntry);
  if (recentWords.length > 30) recentWords.length = 30;
  await chrome.storage.local.set({ recentWords });

  // Notify Side Panel or other listeners
  chrome.runtime
    .sendMessage({
      type: "WORD_DETECTED",
      payload: enrichedEntry,
      saved: Boolean(dictionary[word]),
    })
    .catch(() => {
      // Side panel might be closed; ignore
    });

  return { ok: true, entry: enrichedEntry, saved: Boolean(dictionary[word]) };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      switch (message.type) {
        case "LOOKUP_WORD": {
          const result = await lookupWordFull(message.word, {
            force: Boolean(message.force),
            save: Boolean(message.save),
            sourceTitle: message.sourceTitle || sender?.tab?.title || "",
            sourceUrl: message.sourceUrl || sender?.tab?.url || "",
          });
          sendResponse(result);
          break;
        }

        case "SAVE_WORD": {
          const word = message.entry?.word?.toLowerCase();
          if (!word) {
            sendResponse({ ok: false });
            break;
          }
          const { dictionary = {} } = await chrome.storage.local.get("dictionary");
          dictionary[word] = {
            ...message.entry,
            savedAt: dictionary[word]?.savedAt || Date.now(),
            lookupCount: (dictionary[word]?.lookupCount || 0) + 1,
          };
          await chrome.storage.local.set({ dictionary });
          sendResponse({ ok: true, dictionary });
          break;
        }

        case "DELETE_WORD": {
          const word = message.word?.toLowerCase();
          const { dictionary = {} } = await chrome.storage.local.get("dictionary");
          delete dictionary[word];
          await chrome.storage.local.set({ dictionary });
          sendResponse({ ok: true, dictionary });
          break;
        }

        case "MARK_KNOWN": {
          const word = message.word?.toLowerCase();
          const { knownWords = [] } = await chrome.storage.local.get("knownWords");
          if (word && !knownWords.includes(word)) {
            knownWords.push(word);
            await chrome.storage.local.set({ knownWords });
          }
          sendResponse({ ok: true, knownWords });
          break;
        }

        case "UNMARK_KNOWN": {
          const word = message.word?.toLowerCase();
          const { knownWords = [] } = await chrome.storage.local.get("knownWords");
          const updated = knownWords.filter((w) => w !== word);
          await chrome.storage.local.set({ knownWords: updated });
          sendResponse({ ok: true, knownWords: updated });
          break;
        }

        case "GET_STATE": {
          const stored = await chrome.storage.local.get([
            "settings",
            "dictionary",
            "knownWords",
            "recentWords",
          ]);
          sendResponse({
            ok: true,
            settings: { ...DEFAULT_SETTINGS, ...(stored.settings || {}) },
            dictionary: stored.dictionary || {},
            knownWords: stored.knownWords || [],
            recentWords: stored.recentWords || [],
          });
          break;
        }

        case "UPDATE_SETTINGS": {
          const { settings = {} } = await chrome.storage.local.get("settings");
          const updated = { ...DEFAULT_SETTINGS, ...settings, ...(message.settings || {}) };
          await chrome.storage.local.set({ settings: updated });
          sendResponse({ ok: true, settings: updated });
          break;
        }

        case "CLEAR_RECENT": {
          await chrome.storage.local.set({ recentWords: [] });
          sendResponse({ ok: true });
          break;
        }

        case "OPEN_SIDE_PANEL": {
          if (chrome.sidePanel && sender?.tab?.windowId) {
            await chrome.sidePanel.open({ windowId: sender.tab.windowId });
          }
          sendResponse({ ok: true });
          break;
        }

        default:
          sendResponse({ ok: false, error: "Unknown message type" });
      }
    } catch (err) {
      sendResponse({ ok: false, error: err.message });
    }
  })();
  return true; // keep message channel open for async response
});
