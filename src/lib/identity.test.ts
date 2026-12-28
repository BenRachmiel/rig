import { describe, it, expect } from "vitest";
import { preampHeaders } from "./identity";

describe("preampHeaders", () => {
  it("identifies by the subject, and passes the name and address on encoded", () => {
    const headers = new Headers({
      "x-forwarded-user": "CgExEgZnaXRodWI",
      "x-forwarded-preferred-username": "Ada Lovelace",
      "x-forwarded-email": "ada@example.org",
      "remote-user": "spoofed",
    });
    expect(preampHeaders(headers)).toEqual({
      "remote-user": "CgExEgZnaXRodWI",
      "remote-name": "Ada%20Lovelace",
      "remote-email": "ada%40example.org",
    });
  });

  it("reads the name as the UTF-8 it was sent in", () => {
    const sent = Buffer.from("José", "utf8").toString("latin1");
    const headers = new Headers({ "x-forwarded-user": "s", "x-forwarded-preferred-username": sent });
    expect(preampHeaders(headers)["remote-name"]).toBe("Jos%C3%A9");
  });

  it.each([
    [{ "remote-user": "carol" }, "rig"],
    [{}, "rig"],
  ] as [Record<string, string>, string][])("%o is %s", (headers, subject) => {
    expect(preampHeaders(new Headers(headers))).toEqual({ "remote-user": subject });
  });
});
