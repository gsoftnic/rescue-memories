import Link from "next/link";
import type { ReactNode } from "react";
import { SignOutButton } from "@/app/(auth)/SignOutButton";
import { currentUserId } from "@/app/altar/data";
import { CandleGlyph } from "@/components/candle/CandleGlyph";

/** Mobile-first shell with header, nav, main, and footer landmarks. One `main` per page. */
export async function AppShell({ children }: { children: ReactNode }) {
  const signedIn = (await currentUserId()) !== null;
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="absolute -top-20 left-2 z-10 rounded bg-warm-ivory px-4 py-3 text-midnight-indigo focus:top-2"
      >
        Skip to content
      </a>
      <header className="border-b border-indigo-gray">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-3 px-4 py-2 sm:px-6">
          <Link href="/" className="inline-flex min-h-11 items-center gap-2 font-serif text-xl font-semibold sm:text-2xl">
            <CandleGlyph state="Golden_Flame" size="sm" />
            Rescue Memories
          </Link>
          {signedIn ? (
            <nav aria-label="Primary">
              <ul className="flex items-center gap-1">
                <li>
                  <Link href="/altar" className="nav-link">
                    Altar
                  </Link>
                </li>
                <li>
                  <SignOutButton />
                </li>
              </ul>
            </nav>
          ) : null}
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        {children}
      </main>
      <footer className="border-t border-indigo-gray px-4 py-6 text-center text-sm text-muted-silver sm:px-6">
        <p className="font-serif text-base">Every family keeps its own stories.</p>
      </footer>
    </div>
  );
}
