import Link from "next/link";
import { AuthForm } from "../AuthForm";
import { signUpAction } from "../actions";

export const metadata = { title: "Sign up | Rescue Memories" };

export default function SignUpPage() {
  return (
    <section className="panel mx-auto max-w-md">
      <h1 className="text-center">Create your account</h1>
      <p className="mt-2 text-center text-muted-silver">A private place for the stories you want to keep.</p>
      <AuthForm action={signUpAction} mode="sign-up" />
      <p className="mt-6">
        Already have an account? <Link href="/sign-in" className="underline">Sign in</Link>
      </p>
    </section>
  );
}
