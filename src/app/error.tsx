"use client";

import { ErrorState } from "@/components/StateViews";

// The error object is intentionally not rendered: no technical detail reaches the user.
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <ErrorState action={{ label: "Try again", onClick: reset }} />;
}
