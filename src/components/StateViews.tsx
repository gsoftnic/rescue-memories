import Link from "next/link";
import type { ReactNode } from "react";

export interface StateAction {
  label: string;
  href?: string;
  onClick?: () => void;
}

function ActionControl({ action, primary = true }: { action: StateAction; primary?: boolean }) {
  const className = `btn ${primary ? "btn-primary" : "btn-secondary"}`;
  if (action.href) {
    return (
      <Link href={action.href} className={className}>
        {action.label}
      </Link>
    );
  }
  return (
    <button type="button" onClick={action.onClick} className={className}>
      {action.label}
    </button>
  );
}

/** Calm loading indicator with visible text and no fake progress. */
export function LoadingState({ message = "Gathering your memories…" }: { message?: string }) {
  return (
    <div role="status" className="py-12 text-center">
      <p className="font-serif text-xl text-muted-silver">{message}</p>
    </div>
  );
}

/** Respectful error with a next step. Never pass raw error details. */
export function ErrorState({
  title = "Something went wrong",
  message = "We could not finish that. Your memories are safe. Please try again.",
  action,
}: {
  title?: string;
  message?: string;
  action?: StateAction;
}) {
  return (
    <div role="alert" className="mx-auto max-w-xl py-12 text-center">
      <h1 className="text-3xl">{title}</h1>
      <p className="mt-4 text-muted-silver">{message}</p>
      {action ? (
        <div className="mt-8">
          <ActionControl action={action} />
        </div>
      ) : null}
    </div>
  );
}

/** Empty state that names the missing item in context and offers one next step. */
export function EmptyState({
  title,
  message,
  action,
  children,
}: {
  title: string;
  message: string;
  action: StateAction;
  children?: ReactNode;
}) {
  return (
    <section className="mx-auto max-w-xl rounded-lg border border-indigo-gray bg-muted-blue px-6 py-10 text-center">
      <h2 className="text-2xl">{title}</h2>
      <p className="mt-3 text-muted-silver">{message}</p>
      {children}
      <div className="mt-8">
        <ActionControl action={action} />
      </div>
    </section>
  );
}
