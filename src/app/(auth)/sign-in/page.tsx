import Link from "next/link";
import { AuthForm } from "../AuthForm";
import { signInAction } from "../actions";

export const metadata = { title: "Sign in | Rescue Memories" };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return (
    <section className="panel mx-auto max-w-md">
      <h1 className="text-center">Welcome back</h1>
      <p className="mt-2 text-center text-muted-silver">Sign in to return to your altar.</p>
      <AuthForm action={signInAction} mode="sign-in" next={next} />
      <p className="mt-6">
        New here? <Link href="/sign-up" className="underline">Create an account</Link>
      </p>
    </section>
  );
}
