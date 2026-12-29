import { RidgeHero } from "@/components/home/ridge-hero";
import { FromADecade, JumpBackIn, RecentlyAdded, YourPlaylists } from "@/components/home/shelves";
import { WeekLine } from "@/components/home/week-line";

export default function Home() {
  return (
    <div className="page flex flex-col gap-8">
      <h1 className="sr-only">Home</h1>
      <RidgeHero />
      <WeekLine />
      <JumpBackIn />
      <YourPlaylists />
      <FromADecade />
      <RecentlyAdded />
    </div>
  );
}
