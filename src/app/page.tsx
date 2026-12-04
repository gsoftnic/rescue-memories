import Link from "next/link";
import { CandleGlyph } from "@/components/candle/CandleGlyph";
import { CANDLE_LABELS, CANDLE_MEANINGS } from "@/components/candle/candle-text";
import type { CandleState } from "@/server/candle/calculator";

const STATES: CandleState[] = ["Unlit", "Pale_Flame", "Golden_Flame"];

export default function Home() {
  return (
    <div className="mx-auto max-w-3xl">
      <section className="flex flex-col items-center py-4 text-center sm:py-12">
        <CandleGlyph state="Golden_Flame" />
        <h1 className="mt-6 text-balance">Rescue Memories</h1>
        <p className="mt-4 font-serif text-2xl text-warm-ivory sm:text-3xl">
          Light a Candle. Keep Their Stories Alive.
        </p>
        <p className="mt-6 max-w-xl text-muted-silver">
          A private place for the photographs and stories of the people you love. We help you recover what an old
          photograph holds. You decide what is true.
        </p>
        <div className="mt-10 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <Link href="/sign-up" className="btn btn-primary">
            Begin your altar
          </Link>
          <Link href="/sign-in" className="btn btn-secondary">
            Sign in
          </Link>
        </div>
      </section>

      <section aria-labelledby="candles-heading" className="mt-12 border-t border-indigo-gray pt-10 sm:mt-16">
        <h2 id="candles-heading" className="text-center">
          What each candle means
        </h2>
        <ul className="mt-8 grid grid-cols-1 gap-8 sm:grid-cols-3">
          {STATES.map((state) => (
            <li key={state} className="flex flex-col items-center text-center">
              <CandleGlyph state={state} />
              <p className="mt-3 font-semibold">{CANDLE_LABELS[state]}</p>
              <p className="mt-1 max-w-56 text-sm text-muted-silver">{CANDLE_MEANINGS[state]}</p>
            </li>
          ))}
        </ul>
        <p className="mx-auto mt-10 max-w-xl text-center text-sm text-muted-silver">
          Anything suggested by AI stays marked as a suggestion until your family confirms it. Your original photographs
          are never replaced.
        </p>
      </section>
    </div>
  );
}
