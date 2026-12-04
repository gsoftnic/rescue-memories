import Link from "next/link";
import type { ReactNode } from "react";
import type { NicheData } from "./data";

const dateFormat = new Intl.DateTimeFormat("en", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

export function formatLifeDates(birth: Date | null, death: Date | null): string {
  if (birth && death) return `${dateFormat.format(birth)} – ${dateFormat.format(death)}`;
  if (birth) return `Born ${dateFormat.format(birth)}`;
  if (death) return `Died ${dateFormat.format(death)}`;
  return "";
}

/**
 * One niche in the sanctuary: an arched portrait on its own shelf, with the candle beneath.
 * The portrait, name and a visible "Open memorial" cue form one link; the candle stays outside it.
 * `candleSlot` renders the same candle as the Memorial header.
 */
export function Niche({ niche, candleSlot }: { niche: NicheData; candleSlot?: ReactNode }) {
  const dates = formatLifeDates(niche.birthDate, niche.deathDate);
  return (
    <li className="niche row-span-3 grid grid-rows-subgrid justify-items-center gap-y-0">
      <Link
        href={`/memorials/${niche.id}`}
        className="niche-link flex w-full max-w-60 flex-col items-center self-start text-center"
        aria-label={`Open memorial for ${niche.name}`}
      >
        <div className="niche-alcove aspect-[3/4] w-full overflow-hidden rounded-t-full border border-indigo-gray bg-deep-navy">
          {niche.portraitUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={niche.portraitUrl} alt={`Portrait of ${niche.name}`} className="h-full w-full object-cover" />
          ) : (
            <div
              role="img"
              aria-label={`No portrait yet for ${niche.name}`}
              className="flex h-full w-full items-center justify-center bg-muted-blue font-serif text-6xl text-muted-silver"
            >
              {niche.name.trim().charAt(0).toUpperCase()}
            </div>
          )}
        </div>
        <h3 className="niche-name mt-5 text-2xl">{niche.name}</h3>
        {dates ? <p className="mt-1 text-sm text-muted-silver">{dates}</p> : null}
        <span className="mt-2 text-sm text-muted-silver">Open memorial</span>
      </Link>
      <div data-candle-slot={niche.id} className="min-h-6 pt-5 text-sm">
        {candleSlot}
      </div>
    </li>
  );
}
