# Rig

Music library management frontend. Browse and fix your library, discover albums blindly, and mint credentials for Subsonic clients.

Built with Next.js 16, React 19, and Tailwind CSS v4. Fronts **Preamp** (Go, Subsonic-compatible server).

## Tabs

**Library** — Browse artists and albums, scan for new files, and fix metadata issues (missing art, genres, years, zero-duration tracks). Inline editing for quick fixes.

**Reverb** — Blind music discovery. Listen to anonymous 30-second clips, swipe to skip or commit to the full album. A Joy Division-style oscilloscope or the cover art (or both) reacts to the audio in real time, with synced lyrics in several layouts.

**Credentials** — Create, renew, and revoke authentication credentials for Subsonic-compatible music clients (DSub, Symfonium, etc.).

## Deployment

Designed for Kubernetes. The Helm chart (`chart/rig`) deploys Rig and Preamp together as sub-charts.

```bash
helm install rig oci://ghcr.io/benrachmiel/rig/charts/rig
```

Authentication is handled by an oauth2-proxy sidecar using OIDC. Configure an OIDC provider (Dex, Keycloak, etc.) and set the issuer URL, client ID, and secrets in your Helm values.

A Docker image is also available for standalone use:

```bash
docker pull ghcr.io/benrachmiel/rig:latest
```

### Environment

| Variable | Default | Purpose |
|----------|---------|---------|
| `PREAMP_ADMIN_URL` | `http://localhost:4534` | Preamp admin API |
| `PREAMP_URL` | `http://localhost:4533` | Preamp Subsonic API |
| `MUSIC_DIR` | `/music` | Path to music library, writable |
| `DATA_DIR` | `/data` | Writable state for recommendations and artist photos (`discover.json`) |
| `LISTENBRAINZ_TOKEN` | unset | ListenBrainz user token; required to refresh recommendations |

### Outbound requests

Rig calls MusicBrainz (and, for recommendations, ListenBrainz; for artist photos, Wikidata and Wikimedia Commons) from the server. Every such request sends

```
User-Agent: rig/1.0 (https://github.com/BenRachmiel/rig)
```

MusicBrainz throttles anonymous or generic User-Agents together in one shared bucket and answers `503`, so keep this string specific to the project and don't put personal contact details in it. MusicBrainz also allows about one request per second.

### Artist photos

After each refresh on the Discover tab, Rig looks for a photo of every matched artist and saves it as `artist.jpg` or `artist.png` in the artist's folder, where Preamp finds it. Each artist is looked up once, and again after 30 days if there was no photo. Correcting an artist's match replaces the photo on the next refresh. A photo you put there yourself is never touched.

## Development

```bash
just dev       # full stack (Preamp + Rig)
just dev-rig   # Rig only (assumes backends running)
npm test       # run tests
npm run build  # production build
```

## PWA

Installable as a progressive web app. Fullscreen mode on mobile for an immersive experience. Screen wake lock keeps the display on during playback.

Static assets (`manifest.json`, `sw.js`, icons) must be excluded from auth if running behind an OAuth proxy.
