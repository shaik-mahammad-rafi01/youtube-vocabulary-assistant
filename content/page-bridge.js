// Runs in MAIN world on YouTube to fetch caption transcripts even when CC is OFF.
(function () {
  if (window.__VIDVOCAB_BRIDGE__) return;
  window.__VIDVOCAB_BRIDGE__ = true;

  let lastFetchedVideoId = "";
  let inFlightVideoId = "";

  async function extractYouTubeCaptions() {
    if (!location.hostname.includes("youtube.com")) return;

    try {
      const urlParams = new URLSearchParams(location.search);
      const shortsMatch = location.pathname.match(/\/shorts\/([^/?]+)/);
      const currentUrlVideoId = urlParams.get("v") || (shortsMatch ? shortsMatch[1] : "");

      const player = document.getElementById("movie_player");
      const playerResp =
        player && typeof player.getPlayerResponse === "function" && player.getPlayerResponse();
      const resp =
        playerResp && (!currentUrlVideoId || playerResp?.videoDetails?.videoId === currentUrlVideoId)
          ? playerResp
          : !currentUrlVideoId || window.ytInitialPlayerResponse?.videoDetails?.videoId === currentUrlVideoId
          ? window.ytInitialPlayerResponse
          : null;

      const videoId = resp?.videoDetails?.videoId || currentUrlVideoId;

      if (!videoId || videoId === lastFetchedVideoId || videoId === inFlightVideoId) return;

      const tracks = resp?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
      if (!Array.isArray(tracks) || tracks.length === 0) {
        if (resp) {
          lastFetchedVideoId = videoId;
          window.postMessage({ type: "VIDVOCAB_YT_CUES", videoId, cues: [] }, "*");
        }
        return;
      }

      // Prefer manual English ('en'), then auto-generated English ('a.en'), then any 'en*'
      const englishTracks = tracks.filter((t) =>
        (t.languageCode || "").toLowerCase().startsWith("en")
      );
      const chosen =
        englishTracks.find((t) => t.kind !== "asr") ||
        englishTracks[0] ||
        tracks[0];

      if (!chosen?.baseUrl) return;

      inFlightVideoId = videoId;
      const jsonUrl = chosen.baseUrl.includes("fmt=")
        ? chosen.baseUrl
        : `${chosen.baseUrl}&fmt=json3`;

      const res = await fetch(jsonUrl, { credentials: "include" });
      if (!res.ok) {
        inFlightVideoId = "";
        return;
      }

      const text = await res.text();
      if (!text) {
        inFlightVideoId = "";
        return;
      }

      const data = JSON.parse(text);
      if (!Array.isArray(data.events)) {
        inFlightVideoId = "";
        return;
      }

      const cues = data.events
        .filter((ev) => Array.isArray(ev.segs) && typeof ev.tStartMs === "number")
        .map((ev) => ({
          startMs: ev.tStartMs,
          endMs: ev.tStartMs + (ev.dDurationMs || 4000),
          text: ev.segs
            .map((s) => s.utf8 || "")
            .join("")
            .replace(/\n/g, " ")
            .trim(),
        }))
        .filter((c) => c.text.length > 0);

      lastFetchedVideoId = videoId;
      inFlightVideoId = "";

      window.postMessage(
        {
          type: "VIDVOCAB_YT_CUES",
          videoId,
          cues,
        },
        "*"
      );
    } catch (_) {
      inFlightVideoId = "";
    }
  }

  window.addEventListener("yt-navigate-finish", () => {
    lastFetchedVideoId = "";
    inFlightVideoId = "";
    window.postMessage({ type: "VIDVOCAB_YT_RESET" }, "*");
    setTimeout(extractYouTubeCaptions, 700);
    setTimeout(extractYouTubeCaptions, 2000);
    setTimeout(extractYouTubeCaptions, 4000);
  });

  window.addEventListener("message", (event) => {
    if (event.source === window && event.data?.type === "VIDVOCAB_REQUEST_YT_TRACKS") {
      extractYouTubeCaptions();
    }
  });

  setTimeout(extractYouTubeCaptions, 1000);
  setTimeout(extractYouTubeCaptions, 2800);
})();
