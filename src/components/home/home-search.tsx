"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { LibrarySearch } from "@/components/library/library-search";

const QUERY_PARAM = "q";
const inAddress = () => new URLSearchParams(window.location.search).get(QUERY_PARAM) ?? "";

/**
 * The library's search, over the home page. What is searched for is in the address: Back from a result
 * returns to it, and Home in the menu leads out of it.
 */
export function HomeSearch({ children }: { children: React.ReactNode }) {
  const param = useSearchParams().get(QUERY_PARAM) ?? "";
  const [query, setQuery] = useState(param);
  const typed = useRef(param);

  // Goes by the address itself: `param` can lag behind what has been typed since
  useEffect(() => {
    const now = inAddress();
    if (now === typed.current) return;
    typed.current = now;
    setQuery(now);
  }, [param]);

  const type = (wanted: string) => {
    typed.current = wanted;
    setQuery(wanted);
    window.history.replaceState(null, "", wanted ? `?${new URLSearchParams({ [QUERY_PARAM]: wanted })}` : window.location.pathname);
  };

  return <LibrarySearch query={query} onQuery={type}>{children}</LibrarySearch>;
}
