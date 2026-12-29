import { RunnerList } from "@/components/admin/runner-list";

export default function BackgroundPage() {
  return (
    <section className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Looked up ahead of time, so that pages open with everything on them. Only what is new or a month old is asked for, and
        anyone opening a page goes first. A first run over a large library takes hours: MusicBrainz allows one request a second.
      </p>
      <RunnerList />
    </section>
  );
}
