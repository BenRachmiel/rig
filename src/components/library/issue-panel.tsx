"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { RefreshCw } from "lucide-react";
import { IssueTable } from "@/components/library/issue-table";
import { IssueWizard } from "@/components/library/issue-wizard";
import { preampApi } from "@/lib/preamp-api";
import { reportError } from "@/lib/report-error";
import { createLatest } from "@/lib/latest";
import * as libraryApi from "@/lib/library-api";
import type { Stats, IssuesResponse, LibraryEntry } from "@/types/api";

type IssueKey =
  | "albums_missing_art"
  | "albums_no_year"
  | "albums_no_genre"
  | "albums_missing_lyrics"
  | "songs_unknown_artist"
  | "songs_no_genre"
  | "songs_no_year"
  | "songs_zero_duration";

const ISSUE_LABELS: Record<IssueKey, string> = {
  albums_missing_art: "Albums missing cover art",
  albums_no_year: "Albums missing year",
  albums_no_genre: "Albums missing genre",
  albums_missing_lyrics: "Albums missing synced lyrics",
  songs_unknown_artist: "Songs by Unknown Artist",
  songs_no_genre: "Songs missing genre",
  songs_no_year: "Songs missing year",
  songs_zero_duration: "Songs with zero duration",
};

/**
 * The badge's figure, kept to what wants fixing: missing lyrics are left out. A year or genre gap is
 * counted once, by album or by song, whichever finds more: stray songs show in no album's count.
 */
export function issueCount(stats: Stats): number {
  return (
    stats.albums_missing_art +
    Math.max(stats.albums_no_year, stats.songs_no_year) +
    Math.max(stats.albums_no_genre, stats.songs_no_genre) +
    stats.songs_unknown_artist +
    stats.songs_zero_duration
  );
}

interface IssuePanelProps {
  stats: Stats;
  artists: LibraryEntry[];
  onStatsRefresh: () => void;
  /** Goes up after a scan, when the list on show may have changed. */
  scans: number;
}

export function IssuePanel({ stats, artists, onStatsRefresh, scans }: IssuePanelProps) {
  const [activeIssue, setActiveIssue] = useState<IssueKey | null>(null);
  const [issueData, setIssueData] = useState<IssuesResponse | null>(null);
  const [issueOffset, setIssueOffset] = useState(0);
  const [loadingIssue, setLoadingIssue] = useState(false);
  const [wizard, setWizard] = useState<{ issue: IssueKey; startAt?: string } | null>(null);

  const [claimFetch] = useState(createLatest);
  // For handleSaved, which outlives the render it was made in
  const shownIssue = useRef<IssueKey | null>(null);

  const fetchIssues = useCallback(async (type: IssueKey, offset: number) => {
    const current = claimFetch();
    setLoadingIssue(true);
    try {
      const data = await preampApi.issues(type, 50, offset);
      if (!current()) return;
      setIssueData((previous) =>
        offset > 0 && previous
          ? { items: [...previous.items, ...data.items] as typeof data.items, total: data.total }
          : data,
      );
      setIssueOffset(offset);
    } catch (e) {
      if (current()) reportError("Could not load issues")(e);
    } finally {
      if (current()) setLoadingIssue(false);
    }
  }, [claimFetch]);

  useEffect(() => {
    if (scans && shownIssue.current) fetchIssues(shownIssue.current, 0);
  }, [scans, fetchIssues]);

  const handleIssueClick = (key: IssueKey) => {
    if (activeIssue === key) {
      shownIssue.current = null;
      claimFetch();
      setLoadingIssue(false);
      setActiveIssue(null);
      setIssueData(null);
      setIssueOffset(0);
      return;
    }
    shownIssue.current = key;
    setActiveIssue(key);
    setIssueData(null);
    setIssueOffset(0);
    fetchIssues(key, 0);
  };

  const handleLoadMore = () => {
    if (!activeIssue || !issueData) return;
    fetchIssues(activeIssue, issueOffset + 50);
  };

  const handleSaved = async () => {
    const waitForRescan = async () => {
      await new Promise((r) => setTimeout(r, 500));
      for (let i = 0; i < 20; i++) {
        const s = await libraryApi.scanStatus();
        if (!s.scanning) return;
        await new Promise((r) => setTimeout(r, 500));
      }
    };
    await waitForRescan().catch(reportError("Could not read scan status"));
    if (shownIssue.current) {
      fetchIssues(shownIssue.current, 0);
    }
    onStatsRefresh();
  };

  const issues: { key: IssueKey; label: string; count: number }[] =
    (Object.entries(ISSUE_LABELS) as [IssueKey, string][])
      .map(([key, label]) => ({
        key,
        label,
        count: stats[key],
      }))
      .filter((i) => i.count > 0);

  return (
    <>
      {issues.length === 0 ? (
        <p className="text-sm text-muted-foreground py-4 text-center">
          No data quality issues found — your library is clean.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col border-y divide-y">
            {issues.map((i) => (
              <button
                key={i.key}
                type="button"
                className={`flex items-center justify-between px-3 py-2 pointer-coarse:py-3 text-sm transition-colors text-left ${
                  activeIssue === i.key
                    ? "bg-accent"
                    : "hover:bg-muted"
                }`}
                onClick={() => handleIssueClick(i.key)}
              >
                <span>{i.label}</span>
                <span className="font-mono tabular-nums text-muted-foreground">
                  {i.count}
                </span>
              </button>
            ))}
          </div>

          {activeIssue && issueData && (
            <div className="rounded-lg border p-4 bg-card">
              <h3 className="font-medium mb-3">
                {ISSUE_LABELS[activeIssue]}
              </h3>
              <IssueTable
                key={activeIssue}
                type={activeIssue}
                items={issueData.items}
                total={issueData.total}
                onLoadMore={handleLoadMore}
                onSaved={handleSaved}
                onFixAll={(startAt) => setWizard({ issue: activeIssue, startAt })}
              />
            </div>
          )}

          {activeIssue && loadingIssue && !issueData && (
            <div className="flex justify-center py-8">
              <RefreshCw className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          )}
        </div>
      )}

      {wizard && (
        <IssueWizard
          issueType={wizard.issue}
          startAt={wizard.startAt}
          open
          onOpenChange={(open) => {
            if (!open) setWizard(null);
          }}
          onComplete={handleSaved}
          existingArtists={artists.map((a) => a.name)}
        />
      )}
    </>
  );
}
