import { describe, it, expect, vi } from "vitest";
import { fetchAllIssues } from "./fetch-all-issues";
import { preampApi } from "./preamp-api";

const page = (count: number, total: number) =>
  ({ items: Array.from({ length: count }, (_, i) => ({ path: String(i) })), total }) as never;

describe("fetchAllIssues", () => {
  it("pages until it has the total", async () => {
    const issues = vi.spyOn(preampApi, "issues")
      .mockResolvedValueOnce(page(50, 60))
      .mockResolvedValueOnce(page(10, 60));
    expect(await fetchAllIssues("songs_no_year")).toHaveLength(60);
    expect(issues).toHaveBeenLastCalledWith("songs_no_year", 50, 50);
  });

  it("stops on an empty page if the list shrank", async () => {
    vi.spyOn(preampApi, "issues").mockResolvedValueOnce(page(50, 60)).mockResolvedValueOnce(page(0, 60));
    expect(await fetchAllIssues("songs_no_year")).toHaveLength(50);
  });

  it("propagates a failure", async () => {
    vi.spyOn(preampApi, "issues").mockRejectedValueOnce(new Error("502"));
    await expect(fetchAllIssues("songs_no_year")).rejects.toThrow("502");
  });
});
