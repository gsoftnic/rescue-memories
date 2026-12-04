"use client";

import { createContext, useCallback, useContext, useState } from "react";
import type { ReactNode } from "react";

export type AnnouncePriority = "polite" | "assertive";

type Announce = (message: string, priority?: AnnouncePriority) => void;

const AnnounceContext = createContext<Announce>(() => {});

/** Announce loading/success (polite) or error (assertive) changes to assistive technology. */
export function useAnnounce(): Announce {
  return useContext(AnnounceContext);
}

/**
 * Renders two persistent live regions and exposes `useAnnounce`.
 * Polite is for loading and success; assertive is for errors.
 */
export function LiveRegionProvider({ children }: { children: ReactNode }) {
  const [polite, setPolite] = useState("");
  const [assertive, setAssertive] = useState("");

  const announce = useCallback<Announce>((message, priority = "polite") => {
    const set = priority === "assertive" ? setAssertive : setPolite;
    // Clear first so repeating the same message is announced again.
    set("");
    setTimeout(() => set(message), 50);
  }, []);

  return (
    <AnnounceContext.Provider value={announce}>
      {children}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only-live">
        {polite}
      </div>
      <div role="alert" aria-live="assertive" aria-atomic="true" className="sr-only-live">
        {assertive}
      </div>
    </AnnounceContext.Provider>
  );
}
