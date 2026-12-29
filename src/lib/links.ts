/** Search links for a record. None of them need a request from rig: the browser follows them. */

const enc = encodeURIComponent;
const query = (artist: string, album?: string) => (album ? `${artist} ${album}` : artist);

/** RYM has no public API; its search page is the stable way in. `l` searches releases, `a` artists. */
export const rymSearchUrl = (artist: string, album?: string) =>
  `https://rateyourmusic.com/search?searchterm=${enc(query(artist, album))}&searchtype=${album ? "l" : "a"}`;

export const bandcampSearchUrl = (artist: string, album?: string) =>
  `https://bandcamp.com/search?q=${enc(query(artist, album))}`;

export const musicBrainzArtistUrl = (mbid: string) => `https://musicbrainz.org/artist/${enc(mbid)}`;

export const musicBrainzReleaseGroupUrl = (mbid: string) => `https://musicbrainz.org/release-group/${enc(mbid)}`;
