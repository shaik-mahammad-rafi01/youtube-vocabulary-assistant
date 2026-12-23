# VidVocab (YouTube Vocabulary Assistant)

A Chrome (Manifest V3) extension that detects difficult English words while you watch videos and shows simple English + Telugu meanings in a side popup. Looked-up words can be saved to a personal dictionary in the side panel.

## Features
- Detects vocabulary from video captions (visible captions and hidden YouTube timedtext tracks, including when CC is off)
- Optional speech-to-text fallback for videos with no captions
- Double-click any word on a page — including while reading an e-book or online book — for an instant English + Telugu meaning popup
- Side popup with simplified English meaning + Telugu translation
- Side panel with **Live Video** feed, **My Dictionary**, and **Settings**
- Auto-save looked-up words to your dictionary (configurable)

## Install (Load Unpacked)
1. Clone or download this repository.
2. Open Chrome and go to `chrome://extensions`.
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select this project folder (`youtube-vocabulary-assistant`).
5. Pin the extension and click the icon to open the VidVocab side panel.

## Usage
- Play a video on YouTube (or another site with captions). Detected words appear in the side popup and the **Live Video** feed.
- If a video has no captions, click **Listen to Video** in the side panel to transcribe audio live.
- Reading a book online or in an e-book reader? Double-click any word to get its meaning instantly.
- Open the **My Dictionary** tab to review saved words; adjust behavior in **Settings**.

## Project Structure
- `manifest.json` — extension manifest (MV3)
- `background/service-worker.js` — background logic (lookups, caching, storage)
- `content/` — content scripts (caption detection, popup, speech fallback)
- `sidepanel/` — side panel UI (live feed, dictionary, settings)
- `data/` — common-word list/filtering data
- `icons/` — extension icons

## Permissions
- `storage`, `sidePanel`, `activeTab`
- Host access to dictionary/translation APIs: `api.dictionaryapi.dev`, `translate.googleapis.com`, `api.mymemory.translated.net`

## License
No license specified.
