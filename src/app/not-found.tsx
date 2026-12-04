import Link from "next/link";

export default function NotFound() {
  return (
    <section className="mx-auto max-w-xl py-12 text-center">
      <h1 className="text-3xl">We could not find that page</h1>
      <p className="mt-4 text-muted-silver">
        The page you are looking for is not here. You can return to your Altar.
      </p>
      <div className="mt-8">
        <Link href="/altar" className="btn btn-primary">
          Go to your Altar
        </Link>
      </div>
    </section>
  );
}
