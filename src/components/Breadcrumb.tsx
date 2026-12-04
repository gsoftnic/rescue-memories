import Link from "next/link";

export interface BreadcrumbProps {
  altarName: string;
  /** Present while a Memorial is open. */
  memorialName?: string;
  altarHref?: string;
}

/**
 * Shows the current location (Altar, then Memorial) and a back control to the parent level.
 * At the top level (Altar) the back control is not rendered.
 */
export function Breadcrumb({ altarName, memorialName, altarHref = "/altar" }: BreadcrumbProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {memorialName ? (
        <Link href={altarHref} className="nav-link">
          <span aria-hidden="true">←&nbsp;</span>Back to {altarName}
        </Link>
      ) : null}
      <nav aria-label="Breadcrumb">
        <ol className="flex flex-wrap items-center gap-2 text-sm text-muted-silver">
          <li aria-current={memorialName ? undefined : "page"}>
            <span className={memorialName ? "" : "text-warm-ivory"}>{altarName}</span>
          </li>
          {memorialName ? (
            <li aria-current="page" className="flex items-center gap-2">
              <span aria-hidden="true">/</span>
              <span className="font-serif text-base text-warm-ivory">{memorialName}</span>
            </li>
          ) : null}
        </ol>
      </nav>
    </div>
  );
}
