"use client";

import { useEffect } from "react";
import { useAnnounce } from "../LiveRegion";

/**
 * Success message after a deletion. It is rendered with the page, so it is visible well over
 * 5 seconds, and it is announced without moving focus (Req 12.8).
 */
export function DeletionBanner({ message }: { message: string }) {
  const announce = useAnnounce();
  useEffect(() => {
    announce(message);
  }, [message, announce]);
  return (
    <p data-deletion-success className="rounded-lg border border-candle-gold bg-muted-blue px-4 py-3">
      {message}
    </p>
  );
}
