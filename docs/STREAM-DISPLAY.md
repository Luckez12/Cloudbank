# Sources display

All registered providers use the same Sources formatter.

```text
⚪ Provider
🎬 Series Title | S01E02
🌐 Server | 1080p | HLS
💬 Softsub: English, Malay | 🔊 Japanese Audio
```

The manifest field `sourceBadge` stores the circle chosen from each available logo.
Sources use white when no logo colour is configured.

Movies omit the episode label. The formatter uses structured source metadata,
matching discovery metadata and the media URL's file extension. It omits missing
details. It does not extract details from legacy display names or titles.
Filename-derived audio evidence, where supplied by a provider, remains labelled
as such.

The formatter runs on the provider's returned sources and makes no network
requests. Run `python3 scripts/embed_stream_display.py` after changing the
formatter to regenerate all standalone provider files.
