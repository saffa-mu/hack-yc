import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center px-6">
      <div className="max-w-[46ch]">
        <h1 className="text-2xl font-extrabold tracking-[-0.02em]">There is no page here.</h1>
        <p className="mt-2 text-sm text-muted">Clarion is a single page. Head back to test a price change.</p>
        <Link href="/" className="mt-4 inline-block rounded bg-ink px-3 py-1.5 text-sm font-semibold text-sheet">
          Open Clarion
        </Link>
      </div>
    </main>
  );
}
