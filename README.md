<div align="center">

<img src="public/icon.svg" width="88" alt="">

# Rig

**A home for your own music library: browse it, repair it, import into it, and rediscover it.**

[![CI](https://github.com/BenRachmiel/rig/actions/workflows/ci.yaml/badge.svg)](https://github.com/BenRachmiel/rig/actions/workflows/ci.yaml)
[![License: GPL v3](https://img.shields.io/badge/license-GPLv3-blue.svg)](LICENSE)

<img src="docs/images/home.webp" alt="The home page: a ridgeline with a play button that opens Reverb, a line summing up the week's listening, and recently played albums. Along the bottom, the waveform of the song that is on, with the places to go and the player under it">

</div>

Rig is the web interface for [Preamp](https://github.com/BenRachmiel/preamp), a small Subsonic-compatible server. Preamp indexes and streams the files; Rig does everything you need a screen for. It works on a phone and installs as an app.

<sub>The screenshots show a made-up library: the artists, covers and lyrics are not real.</sub>

## What it does

### Reverb: listen without knowing

Blind music discovery. Anonymous 30-second clips from your own library: skip, go back, or commit and play the whole album. A Joy Division-style oscilloscope moves with the sound, or choose the cover art, or both. Synced lyrics come in several layouts, and an album's seek bar is the track's waveform. Immersive mode gives the whole screen to the lyrics and the visual, and to nothing else until you tap or move.

Downloading a track ahead to draw its waveform works in Chromium-based browsers only.

![The full player: an oscilloscope above the track's waveform and controls, with synced lyrics scrolling beside them](docs/images/reverb.webp)

<p align="center">
  <img src="docs/images/clip-mobile.webp" width="280" alt="An anonymous clip on a phone, showing only the oscilloscope">
  &nbsp;&nbsp;
  <img src="docs/images/album-mobile.webp" width="280" alt="An album playing on a phone: the oscilloscope, the track's waveform and the controls, above a row to switch to the lyrics or the queue">
</p>

### Library: browse and repair

![The library as a grid of album covers](docs/images/library.webp)

An artist's page has their albums in a row that plays from the cover, your own history with them, what Wikipedia says, who sounds like them and who they are connected to (bright if you have them, faint if not), and which releases you don't have.

![An artist page: the albums in a row, a year of plays and the most played songs, and a biography whose album names play when tapped](docs/images/artist.webp)

An album's page shows what you play on it, its credits, label and release details from MusicBrainz and more by the same artist.

![An album page: the track list with a bar for how often each is played, play totals, credits and the story of the album](docs/images/album.webp)

<p align="center">
  <img src="docs/images/home-mobile.webp" width="280" alt="The home page on a phone, with the console at the bottom: the song that is on over the places to go">
  &nbsp;&nbsp;
  <img src="docs/images/artist-mobile.webp" width="280" alt="An artist page on a phone">
</p>

Browse by date added, name or artist, open an artist's albums in place (on a phone, on their own page) and play them from the cover, search by lyrics, genre and year, and edit tags, covers and folders in place. Tap a cover or a photo to see it whole. Every song, album, artist and playlist has a menu at a right click or a long press: play, queue, add to a playlist, and go to the album or artist. A song can be rated and marked as a favorite there too.

**Admin → Library** lists what is missing (art, genres, years, synced lyrics, durations) and walks you through fixing it, album by album.
Lyrics come from [LRCLIB](https://lrclib.net). You read what was found and untick what you don't want before anything is written. When a song's lyrics are not found, or are the wrong ones, find it on LRCLIB yourself and paste the link. A track known to have no words is marked `[Instrumental]`, so it stops counting as a gap.

![Lyrics found for each track of an album, waiting for approval](docs/images/lyrics.webp)

### Import: you choose, or a model proposes

![An album staged for import, with every tag change on the left and the chat with the model on the right](docs/images/import.webp)

A language model of your choice matches the rips in your inbox to MusicBrainz albums, with its thinking on show and a chat to steer it. Every tag, file name, cover and lyric is staged for review first. Where the model picks the wrong album or none, search MusicBrainz yourself or paste a MusicBrainz or Discogs link, and choose the edition that fits.

A model is optional. Without one, or with **Scan without the model**, you pick each album and edition from MusicBrainz yourself. For what MusicBrainz does not have, **Use the files’ tags** stages the names and numbers the files already carry, for you to correct.

Before approving you can move tracks up and down and upload a cover. **Files in the inbox** shows everything waiting there, and lets you delete folders and files for good.

The model never touches files. Once you approve an album, Rig copies it, checks that the audio is identical, moves it into the library, and only then removes the originals. The session lives in memory, so a restart means scanning again.

### Stats: what you play, and what you have

![Listening statistics: time listened, top artist, song, album and genre, and the busiest hour](docs/images/listening.webp)

**Listening** is built from the plays Preamp records, whichever Subsonic client they came from. **Library** answers questions about the collection: count songs, albums, artists, hours, size or plays, grouped by genre, artist, decade, month added and more, filtered and drawn as bars, a line or a list of songs. It starts from presets, and each question lives in its address, so it can be bookmarked. Admins can look at any user's plays, or everybody's.

**Publicize…** puts your listening view on a page that anyone with its link can read without signing in, under a name you choose. When you listen (plays per day or month, time of day, streaks) is left out unless you switch on **Show when I listen**. It is a copy taken then, small cover thumbnails included, and changes only when you press **Refresh** or **Edit** (name and switch, same link). **Copy embed** gives an `<iframe>` for another site; the page takes `?theme=light|dark` and `?range=7d|30d|90d|1y|all`. Admins can remove anyone's page, and removing or disabling a user in Rig removes theirs. Doing that in Preamp's own UI does not, though a page left by a deleted account goes when the same person next opens their Stats page.

### And the rest

- **Home**: the way into Reverb, a search over the whole library, your week's listening in a line with an album to try, and albums to jump back into, from a decade, and recently added.
- **The controls**: on a desktop, a line along the bottom, which is the waveform of the song that is on; click it to seek. The places to go, the song and its buttons are under it, and the queue, the lyrics and the search rise from it. On a phone, a small console that shrinks to a pill as you scroll down and returns as you scroll up. Tap the song for the full player, swipe its cover for the next one, drag along its waveform to seek.
- **Ctrl K** (⌘ K on a Mac), on a desktop: go anywhere or find anything in the library from the keyboard. Space pauses and plays.
- **Queue**: what plays next, to reorder, add to, shuffle or repeat, from the player. **Clear** in it ends playback.
- **Playlists and favorites**: under Library and on the home page. They live in Preamp, so your Subsonic apps have them too.
- **Admin → Background**: has rig look things up ahead of time (who each artist and album is, articles, credits, similar artists, photos, suggested fixes), so that pages open complete. Each can be run and stopped on its own, or all of them in order with **Run all**. A run updates what is missing or out of date, fills gaps only, or refreshes everything. Once run, artists and albums keep up with changes made in Rig.
- **Discover**: artists you don't have yet, recommended from the ones you do with ListenBrainz data. Group your artists into clusters to ask for more of one kind.
- **Credentials**: create, renew and revoke logins for Subsonic clients such as Symfonium, Feishin and Supersonic, under Admin → People (called Keys for listeners).
- **Users**: everyone has their own stars, ratings, playlists, plays, listening statistics and credentials, and shares the library. Name the superadmins (`PREAMP_SUPERADMINS`, chart: `preamp.config.superadmins`, the OIDC `sub` of each) and anyone else who signs in waits for approval. Listeners play music; admins also import, edit, delete, rescan, manage Discover and approve listeners; only superadmins grant or remove admin. A credential can be made to record no plays, or to be read-only.

## How it fits together

```mermaid
flowchart LR
    browser([Browser]) --> proxy[oauth2-proxy]
    proxy --> rig[Rig<br/>Next.js]
    clients([Subsonic clients]) -- "/rest" --> rig
    rig -- "admin API, streaming" --> preamp[Preamp<br/>Go + SQLite]
    rig -- "edits tags, moves files" --> music[(Music library)]
    preamp -- "reads" --> music
    rig -. "imports" .-> llm[Your model]
    rig -. "metadata, covers, lyrics" .-> web[MusicBrainz<br/>ListenBrainz<br/>LRCLIB]
```

The music folder is the source of truth, laid out as `Artist/Album/NN - Title.mp3` plus `cover.jpg`. Rig changes the files, and Preamp's index follows on the next scan.

Built with Next.js 16, React 19 and Tailwind CSS 4.

## Docker

You need Docker Compose and a folder of music laid out as above. In an empty folder:

```bash
curl -O https://raw.githubusercontent.com/BenRachmiel/rig/main/compose.yaml
echo "MUSIC_DIR=/path/to/music" > .env
docker compose up -d
```

Then open <http://localhost:3000>. Albums appear as the first scan finds them.

Rig edits, moves and deletes files in that folder when you ask it to, so keep a backup. It runs as user 1000; if your music belongs to someone else, set `PUID` and `PGID`.

**There is no sign-in**, for Rig or for Subsonic clients, so it only listens on this machine. `RIG_LISTEN=0.0.0.0:3000` opens it to your network, and to everyone on it.

To add sign-in, put a proxy in front that sets `X-Forwarded-User` to a permanent id for the person, and `X-Forwarded-Preferred-Username` and `X-Forwarded-Email` if it has them, drops any of those that the visitor sent, and lets `/rest` through for Subsonic clients. Then set `PREAMP_NO_AUTH=0` and `PREAMP_ENCRYPTION_KEY` to the output of `openssl rand -hex 32`, so clients need a login from Admin → People.

Preamp will not start like that until `PREAMP_SUPERADMINS` names who is in charge, or `PREAMP_OPEN=1` makes everyone who signs in an admin.

The `PREAMP_SUPERADMINS`, `PREAMP_OPEN`, `LISTENBRAINZ_TOKEN`, `INGEST_DIR` and `LLM_*` settings [below](#environment) go in `.env` too.

## Kubernetes

Built for my own cluster, so expect to adapt it: the storage classes default to CephFS and Ceph RBD, and you need an OIDC provider. Settings are in `chart/rig/values.yaml`; Preamp's go under `preamp:` and are listed in [its own chart](https://github.com/BenRachmiel/preamp/blob/main/chart/preamp/values.yaml).

The Helm chart (`chart/rig`) deploys Rig and Preamp together:

```bash
helm install rig oci://ghcr.io/benrachmiel/rig/charts/rig -f values.yaml
```

The image on its own:

```bash
docker pull ghcr.io/benrachmiel/rig/images/rig:latest
```

An oauth2-proxy sidecar handles sign-in over OIDC. Point it at your provider (Dex, Keycloak, etc.) by setting the issuer URL, client ID and secrets in your values.

Rig has no sign-in of its own, so never expose it without a proxy in front. If you bring your own, let `manifest.json`, `sw.js` and the icons through without authentication, or the app cannot be installed. Public listening pages also need `GET /s/<token>`, `GET /s/<token>/cover/<name>` and `GET /_next/static/` let through, matched on the whole path and refusing dot segments (see the chart's rules), and the identity headers must not matter there. Rig limits `/s/` per client, going by `X-Forwarded-For`: set `PROXY_HOPS` (`proxyHops` in the chart, default 2) to the number of proxies that append to it, yours and oauth2-proxy included.

## Configuration

### Environment

| Variable | Default | Purpose |
|----------|---------|---------|
| `PREAMP_ADMIN_URL` | `http://localhost:4534` | Preamp admin API |
| `PREAMP_URL` | `http://localhost:4533` | Preamp Subsonic API |
| `MUSIC_DIR` | `/music` | Path to music library, writable |
| `DATA_DIR` | `/data` | rig's database (`rig.db`): recommendations, artist matches and photos, About text, and the index of tags and lyrics that search uses. A `discover.json` from an older version is imported once |
| `LISTENBRAINZ_TOKEN` | unset | ListenBrainz user token; required to refresh recommendations |
| `INGEST_DIR` | `_slskd` | Folder in `MUSIC_DIR` where rips wait to be imported |
| `LLM_URL` | unset | OpenAI-compatible API, including `/v1`, that plans imports |
| `LLM_MODEL` | unset | Model name to ask for; needs structured output (`response_format: json_schema`) |
| `LLM_API_KEY` | unset | Bearer token for `LLM_URL`, if it wants one |

### Outbound requests

These come from the server. The one exception is Cover Art Archive: the browser loads its covers directly when you preview or pick one.

| Service | For |
|---------|-----|
| MusicBrainz, Cover Art Archive | Matching albums, and their covers |
| LRCLIB | Lyrics |
| ListenBrainz | Recommendations |
| Wikidata, Wikimedia Commons | Artist photos |
| MusicBrainz, Wikidata, Wikipedia | The text about an artist or album, when its page is opened: the folder names are sent, and the answer is kept in `DATA_DIR`, renewed after 30 days or with **Update now** |
| `LLM_URL`, if set | Imports: the inbox's folder names, file names and tags, plus your chat messages |

Every request except those to `LLM_URL` sends

```
User-Agent: rig/1.0 (https://github.com/BenRachmiel/rig)
```

MusicBrainz throttles anonymous or generic User-Agents together in one shared bucket and answers `503`, so keep this string specific to the project and don't put personal contact details in it. MusicBrainz also allows about one request per second.

### Artist photos

After each refresh on the Discover page, Rig looks for a photo of every matched artist and saves it as `artist.jpg` or `artist.png` in the artist's folder, where Preamp finds it. Each artist is looked up once, and again after 30 days if there was no photo. Correcting an artist's match replaces the photo on the next refresh. A photo you put there yourself is never touched.

## Development

```bash
npm ci
npm run dev      # Rig only, with Preamp already running
npm run lint
npm test
npm run build
```

`just dev` starts both, with Preamp checked out beside this repository in `../preamp` and music in `/data/music`.

## License

GPLv3. See [LICENSE](LICENSE).
