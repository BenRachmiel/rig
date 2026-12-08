import { describe, it, expect } from "vitest";
import { albumHref } from "./album-path";

describe("albumHref", () => {
  it("uses the folder names, whatever the mount point", () => {
    expect(albumHref("/srv/media/music/AC_DC/Back in Black/01 - Hells Bells.mp3")).toBe(
      "/library/AC_DC/Back%20in%20Black",
    );
  });

  it("escapes characters that would change the URL", () => {
    expect(albumHref("/music/A?B/C#D/01.mp3")).toBe("/library/A%3FB/C%23D");
  });

  it.each(["", "01.mp3", "/music/01.mp3"])("rejects %j, which has no artist and album folder", (p) => {
    expect(albumHref(p)).toBeNull();
  });
});
