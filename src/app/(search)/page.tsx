import { FromADecade, JumpBackIn, RecentlyAdded, YourPlaylists } from "@/components/home/shelves";

export default function Home() {
  return (
    <div className="flex flex-col gap-8 pt-4">
      <JumpBackIn />
      <YourPlaylists />
      <FromADecade />
      <RecentlyAdded />
    </div>
  );
}
