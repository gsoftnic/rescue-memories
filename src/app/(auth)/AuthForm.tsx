"use client";

import { useActionState } from "react";
import type { AuthFormState } from "./actions";

type Action = (prev: AuthFormState, form: FormData) => Promise<AuthFormState>;

const initial: AuthFormState = { email: "", errors: {} };

export function AuthForm({
  action,
  mode,
  next,
}: {
  action: Action;
  mode: "sign-in" | "sign-up";
  next?: string;
}) {
  const [state, formAction, pending] = useActionState(action, initial);
  const { errors } = state;
  const isSignUp = mode === "sign-up";

  return (
    <form action={formAction} noValidate className="mt-8 flex flex-col gap-5">
      {next ? <input type="hidden" name="next" value={next} /> : null}
      {errors.form ? (
        <p role="alert" className="rounded border border-current p-3">
          {errors.form}
        </p>
      ) : null}

      <div className="flex flex-col gap-1">
        <label htmlFor="email">Email</label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={state.email}
          key={state.email}
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? "email-error" : undefined}
          className="field"
        />
        {errors.email ? (
          <p id="email-error" role="alert" className="text-sm">
            {errors.email}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="password">Password</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete={isSignUp ? "new-password" : "current-password"}
          aria-invalid={errors.password ? true : undefined}
          aria-describedby={
            [isSignUp ? "password-hint" : null, errors.password ? "password-error" : null]
              .filter(Boolean)
              .join(" ") || undefined
          }
          className="field"
        />
        {isSignUp ? (
          <p id="password-hint" className="text-sm text-muted-silver">
            12 to 128 characters.
          </p>
        ) : null}
        {errors.password ? (
          <p id="password-error" role="alert" className="text-sm">
            {errors.password}
          </p>
        ) : null}
      </div>

      <button type="submit" disabled={pending} className="btn btn-primary">
        {pending ? "Please wait" : isSignUp ? "Create account" : "Sign in"}
      </button>
    </form>
  );
}
