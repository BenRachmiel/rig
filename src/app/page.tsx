import { Suspense } from "react";
import { HomeSearch } from "@/components/home/home-search";
import { RidgeHero } from "@/components/home/ridge-hero";
import { FromADecade, JumpBackIn, RecentlyAdded, YourPlaylists } from "@/components/home/shelves";
import { WeekLine } from "@/components/home/week-line";

export default function Home() {
  return (
    <div className="page">
      <h1 className="sr-only">Home</h1>
      <Suspense>
        <HomeSearch>
          <div className="flex flex-col gap-8">
            <RidgeHero />
            <WeekLine />
            <JumpBackIn />
            <YourPlaylists />
            <FromADecade />
            <RecentlyAdded />
          </div>
        </HomeSearch>
      </Suspense>
    </div>
  );
}
