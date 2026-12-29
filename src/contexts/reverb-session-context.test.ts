// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { isAlbumOn, ReverbSessionProvider, useReverbSession } from "./reverb-session-context";
import type { AudioEngineCallbacks } from "@/hooks/use-audio-engine";
import { reverbApi } from "@/lib/reverb-api";
import type { SongID3 } from "@/types/api";

let path = "/reverb";
vi.mock("next/navigation", () => ({ usePathname: () => path }));

let callbacks: AudioEngineCallbacks;
const engine = {
  playClip: vi.fn(),
  playAlbum: vi.fn(),
  playAlbumTrack: vi.fn(),
  setQueue: vi.fn(),
  stop: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  wantsPlay: true,
  pauseRequested: false,
  setCallbacks: (c: AudioEngineCallbacks) => { callbacks = c; },
  clearCallbacks: () => {},
};
const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError } }));
vi.mock("@/contexts/playback-context", () => ({ usePlayback: () => engine }));

const songs = ["1", "2", "3"].map((id) => ({ id, albumId: "a", artist: "A", album: "X", duration: 200 })) as SongID3[];
let root: Root;
let session: ReturnType<typeof useReverbSession>;

function Probe() {
  session = useReverbSession();
  return null;
}
const render = () => act(() => root.render(createElement(ReverbSessionProvider, null, createElement(Probe))));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  path = "/reverb";
  vi.spyOn(reverbApi, "getRandomSongs").mockResolvedValue(songs);
  root = createRoot(document.createElement("div"));
  render();
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe("ReverbSessionProvider", () => {
  it("changes track without reloading the album that is on", async () => {
    path = "/library";
    render();
    const find = vi.spyOn(reverbApi, "findAlbum").mockResolvedValue({ id: "a", name: "X", artist: "A", song: songs } as never);
    await act(async () => session.loadAlbum("A", "X", 0));
    engine.stop.mockClear();
    find.mockClear();
    act(() => session.loadAlbum("A", "X", 2));
    expect(engine.playAlbumTrack).toHaveBeenCalledExactlyOnceWith(2);
    expect(find).not.toHaveBeenCalled();
    expect(engine.stop).not.toHaveBeenCalled();
  });

  it.each([undefined, 0])("pauses, not restarts, what is asked for while on (track %s)", async (index) => {
    vi.spyOn(reverbApi, "findAlbum").mockResolvedValue({ id: "a", name: "X", artist: "A", song: songs } as never);
    await act(async () => session.loadAlbum("A", "X", 0));
    act(() => session.loadAlbum("a", "x", index));
    expect(engine.pause).toHaveBeenCalledOnce();
    expect(engine.playAlbumTrack).not.toHaveBeenCalled();
  });

  it("plays on until the next album is ready, and through the old one ending", async () => {
    path = "/library";
    render();
    const find = vi.spyOn(reverbApi, "findAlbum").mockResolvedValue({ id: "a", name: "X", artist: "A", song: songs } as never);
    await act(async () => session.loadAlbum("A", "X"));
    let finish!: (a: never) => void;
    find.mockReturnValue(new Promise((r) => { finish = r; }));
    engine.stop.mockClear();
    act(() => session.loadAlbum("A", "Y"));
    act(() => callbacks.onAlbumEnd());
    expect(engine.stop).not.toHaveBeenCalled();
    expect(session).toMatchObject({ pending: { artist: "A", name: "Y" }, state: { phase: "album" } });
    await act(async () => finish({ id: "a", name: "Y", artist: "A", song: songs } as never));
    expect(session).toMatchObject({ pending: null, state: { album: { name: "Y" } } });
  });

  it("starts at a track chosen while its album is loading", async () => {
    path = "/library";
    render();
    const find = vi.spyOn(reverbApi, "findAlbum").mockReturnValue(new Promise(() => {}));
    act(() => session.loadAlbum("A", "X"));
    act(() => session.loadAlbum("A", "X"));
    expect(find).toHaveBeenCalledTimes(1);
    find.mockResolvedValue({ id: "a", name: "X", artist: "A", song: songs } as never);
    await act(async () => session.loadAlbum("A", "X", 2));
    expect(session.state).toMatchObject({ phase: "album", albumTrackIndex: 2 });
  });

  /** An album on, and another on its way. */
  async function switching() {
    const find = vi.spyOn(reverbApi, "findAlbum").mockResolvedValue({ id: "a", name: "X", artist: "A", song: songs } as never);
    await act(async () => session.loadAlbum("A", "X"));
    let finish!: (a: never) => void;
    let fail!: (e: Error) => void;
    find.mockReturnValue(new Promise((ok, no) => { finish = ok; fail = no; }));
    act(() => session.loadAlbum("A", "Y"));
    const y = { id: "a", name: "Y", artist: "A", song: songs } as never;
    return { arrive: () => act(async () => finish(y)), fail: () => act(async () => fail(new Error("down"))) };
  }

  it("starts the next album paused when pause was pressed while it loaded", async () => {
    const next = await switching();
    engine.pauseRequested = true;
    render();
    await next.arrive();
    expect(engine.playAlbum).toHaveBeenLastCalledWith(songs, 0, true, "off");
    engine.pauseRequested = false;
  });

  it("drops the next album on going back to clips", async () => {
    await act(async () => session.dispatch({ type: "RESTART" }));
    const next = await switching();
    act(() => session.dispatch({ type: "ABANDON_ALBUM" }));
    await next.arrive();
    expect(session.pending).toBeNull();
    expect(session.state.phase).not.toBe("album");
  });

  it("ends the session when the next album fails after the last one finished", async () => {
    path = "/library";
    render();
    const next = await switching();
    act(() => callbacks.onAlbumEnd());
    await next.fail();
    expect(session.state.phase).toBe("idle");
    expect(toastError).toHaveBeenCalledWith('Could not play "Y": down', expect.anything());
  });

  it("starts over an album that finished while another was loading", async () => {
    path = "/library";
    render();
    await switching();
    act(() => callbacks.onAlbumEnd());
    act(() => session.loadAlbum("A", "X"));
    expect(engine.playAlbumTrack).toHaveBeenLastCalledWith(0);
    expect(session.pending).toBeNull();
  });

  it("never pauses for a link that says play", async () => {
    vi.spyOn(reverbApi, "findAlbum").mockResolvedValue({ id: "a", name: "X", artist: "A", song: songs } as never);
    await act(async () => session.loadAlbum("A", "X"));
    act(() => session.loadAlbum("A", "X", 0, false));
    expect(engine.pause).not.toHaveBeenCalled();
  });

  it("says why an album started away from Reverb did not play", async () => {
    path = "/library";
    render();
    vi.spyOn(reverbApi, "findAlbum").mockResolvedValue(null);
    await act(async () => session.loadAlbum("A", "Gone", 0));
    expect(toastError).toHaveBeenCalledWith(expect.stringContaining("not found"), expect.anything());
    expect(session.state.phase).toBe("idle");
  });

  it("stops clips when the user leaves Reverb", async () => {
    await act(async () => session.dispatch({ type: "RESTART" }));
    engine.stop.mockClear();
    path = "/library";
    render();
    expect(engine.stop).toHaveBeenCalled();
    expect(session.state.phase).toBe("idle");
  });

  it("forgets an error when the user leaves Reverb", async () => {
    vi.spyOn(reverbApi, "findAlbum").mockResolvedValue(null);
    await act(async () => session.loadAlbum("A", "Gone", 0));
    expect(session.state.error).toContain("not found");
    path = "/library";
    render();
    expect(session.state.error).toBeNull();
  });

  it("keeps a chosen album when the user leaves Reverb", async () => {
    vi.spyOn(reverbApi, "findAlbum").mockResolvedValue({ song: songs } as never);
    await act(async () => session.loadAlbum("A", "X", 0));
    engine.stop.mockClear();
    path = "/library";
    render();
    expect(engine.stop).not.toHaveBeenCalled();
    expect(session.state.phase).toBe("album");
  });

  it.each(["/reverb", "/library"])("ends the session, without starting clips, when an album finishes on %s", async (at) => {
    vi.spyOn(reverbApi, "findAlbum").mockResolvedValue({ song: songs } as never);
    await act(async () => session.loadAlbum("A", "X", 0));
    path = at;
    render();
    act(() => callbacks.onAlbumEnd());
    expect(session.state.phase).toBe("idle");
    expect(engine.playClip).not.toHaveBeenCalled();
  });

  it("fetches again on retry after the first clips fail to load", async () => {
    vi.mocked(reverbApi.getRandomSongs).mockRejectedValueOnce(new Error("down"));
    await act(async () => session.dispatch({ type: "RESTART" }));
    expect(session.state).toMatchObject({ phase: "idle", error: "down" });
    await act(async () => session.retry());
    expect(session.state).toMatchObject({ phase: "clip", error: null });
  });

  it("retries the album that failed, not the clips", async () => {
    const find = vi.spyOn(reverbApi, "findAlbum").mockRejectedValueOnce(new Error("down"));
    await act(async () => session.loadAlbum("A", "X", 2));
    find.mockResolvedValue({ song: songs } as never);
    await act(async () => session.retry());
    expect(find).toHaveBeenLastCalledWith("A", "X");
    expect(session.state).toMatchObject({ phase: "album", albumTrackIndex: 2 });
  });

  it("retries a clip's album", async () => {
    await act(async () => session.dispatch({ type: "RESTART" }));
    vi.spyOn(reverbApi, "getAlbum").mockRejectedValueOnce(new Error("down")).mockResolvedValue({ song: songs } as never);
    await act(async () => session.commit());
    expect(session.state).toMatchObject({ phase: "idle", error: "down" });
    await act(async () => session.retry());
    expect(session.state.phase).toBe("album");
  });

  it("can begin again while a dropped session's fetch is still running", async () => {
    vi.mocked(reverbApi.getRandomSongs).mockReturnValueOnce(new Promise(() => {}));
    act(() => session.dispatch({ type: "RESTART" }));
    act(() => session.end());
    await act(async () => session.dispatch({ type: "RESTART" }));
    expect(session.state.phase).toBe("clip");
  });

  it("starts a clip at once when the listener skipped to it", async () => {
    await act(async () => session.dispatch({ type: "RESTART" }));
    act(() => callbacks.onClipEnd(true));
    expect(engine.playClip).toHaveBeenLastCalledWith(expect.objectContaining({ song: songs[1] }), true);
    act(() => callbacks.onClipEnd(false));
    expect(engine.playClip).toHaveBeenLastCalledWith(expect.objectContaining({ song: songs[2] }), false);
  });

  it("drops a response that arrives after the session ended", async () => {
    let finish!: (s: SongID3[]) => void;
    vi.mocked(reverbApi.getRandomSongs).mockReturnValue(new Promise((r) => { finish = r; }));
    act(() => session.dispatch({ type: "RESTART" }));
    act(() => session.end());
    await act(async () => finish(songs));
    expect(session.state.phase).toBe("idle");
    expect(engine.playClip).not.toHaveBeenCalled();
  });

  it("hands a changed queue to the engine without starting over", async () => {
    act(() => session.playSongs(songs.slice(0, 2)));
    expect(engine.playAlbum).toHaveBeenCalledExactlyOnceWith(songs.slice(0, 2), 0, false, "off");
    act(() => session.enqueue([songs[2]], true));
    expect(engine.setQueue).toHaveBeenLastCalledWith([songs[0], songs[2], songs[1]], 0, "off");
    expect(engine.playAlbum).toHaveBeenCalledOnce();
  });

  it("plays what is queued with nothing on", () => {
    act(() => session.enqueue(songs));
    expect(engine.playAlbum).toHaveBeenCalledExactlyOnceWith(songs, 0, false, "off");
  });

  it("keeps what is queued while an album loads, to follow it", async () => {
    path = "/library";
    render();
    let finish!: (a: never) => void;
    vi.spyOn(reverbApi, "findAlbum").mockReturnValue(new Promise((r) => { finish = r; }));
    act(() => session.loadAlbum("A", "X"));
    const extra = { ...songs[0], id: "9" };
    act(() => session.enqueue([extra]));
    await act(async () => finish({ id: "a", name: "X", artist: "A", song: songs } as never));
    expect(session.state.queue.map((i) => i.song.id)).toEqual(["1", "2", "3", "9"]);
  });

  it("finds an album's track wherever the queue has it", async () => {
    vi.spyOn(reverbApi, "findAlbum").mockResolvedValue({ id: "a", name: "X", artist: "A", song: songs } as never);
    await act(async () => session.loadAlbum("A", "X"));
    act(() => session.move(2, 1));
    act(() => session.loadAlbum("A", "X", 1));
    expect(engine.playAlbumTrack).toHaveBeenCalledExactlyOnceWith(2);
  });

  it("plays what was queued when the album it waited for cannot be", async () => {
    path = "/library";
    render();
    let fail!: (e: Error) => void;
    vi.spyOn(reverbApi, "findAlbum").mockReturnValue(new Promise((_, no) => { fail = no; }));
    act(() => session.loadAlbum("A", "X"));
    act(() => { session.enqueue([songs[1]]); });
    await act(async () => fail(new Error("down")));
    expect(toastError).toHaveBeenCalledOnce();
    expect(session.state).toMatchObject({ phase: "album", queue: [{ song: { id: "2" } }] });
  });

  it("queues behind the first song when a second follows it at once", () => {
    const { enqueue } = session;
    act(() => { expect(enqueue([songs[0]])).toBe(true); });
    // The same function, as held by a menu that was opened before
    act(() => { expect(enqueue([songs[1]])).toBe(false); });
    expect(session.state.queue.map((i) => i.song.id)).toEqual(["1", "2"]);
  });

  it("knows the album of a track in any queue, by its folder when the artist differs", () => {
    act(() => session.playSongs([{ ...songs[0], artist: "A feat. B", album: "X", path: "/music/ACDC/X/01.mp3" }]));
    expect(isAlbumOn(session.state, { artist: "AC/DC", name: "X" })).toBe(true);
    expect(isAlbumOn(session.state, { artist: "AC/DC", name: "Y" })).toBe(false);
    act(() => session.loadAlbum("AC/DC", "X"));
    expect(engine.pause).toHaveBeenCalledOnce();
  });

  it("follows the engine by place, even when the queue changed before it reported", () => {
    act(() => session.playSongs(songs.slice(0, 2)));
    act(() => {
      session.enqueue([songs[2]], true);
      callbacks.onAlbumTrackChange(1);
    });
    expect(session.state.queue[session.state.albumTrackIndex].song.id).toBe("2");
  });
});
