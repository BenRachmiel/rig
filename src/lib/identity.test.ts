import { describe, it, expect, vi } from "vitest";

const env = vi.hoisted(() => ({ ADMIN_USERS: [] as string[] }));
vi.mock("@/lib/env", () => env);

import { isAdmin, userOf } from "./identity";

describe("userOf", () => {
  it.each([
    [{ "x-forwarded-preferred-username": "Alice", "x-forwarded-user": "CgExEgZnaXRodWI", "remote-user": "x" }, "Alice"],
    [{ "x-forwarded-user": "bob", "remote-user": "x" }, "bob"],
    [{ "remote-user": "carol" }, "carol"],
    [{}, "rig"],
  ] as [Record<string, string>, string][])("%o is %s", (headers, user) => {
    expect(userOf(new Headers(headers))).toBe(user);
  });
});

describe("isAdmin", () => {
  it("is everyone until admins are named, then only them", () => {
    env.ADMIN_USERS.length = 0;
    expect(isAdmin("anyone")).toBe(true);
    env.ADMIN_USERS.push("Alice");
    expect(isAdmin("Alice")).toBe(true);
    expect(isAdmin("alice")).toBe(false);
    expect(isAdmin("bob")).toBe(false);
  });
});
