import { signOutAction } from "./actions";

/** Drop into any authenticated page or nav. */
export function SignOutButton() {
  return (
    <form action={signOutAction}>
      <button type="submit" className="nav-link">
        Sign out
      </button>
    </form>
  );
}
