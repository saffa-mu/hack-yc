"use client";
// Last line of defence: if rendering throws, show a plain explanation and a way back, never a blank or broken page.
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="grid min-h-screen place-items-center px-6">
      <div className="max-w-[46ch] rounded-md border-2 border-cancel/60 bg-sheet p-6">
        <h1 className="text-2xl font-extrabold tracking-[-0.02em]">Clarion hit a problem loading this page.</h1>
        <p className="mt-2 text-sm text-muted">
          Nothing was sent or saved. Reload to try again; the example decisions replay from recorded runs.
          {error.digest ? <span className="mt-2 block text-xs">Reference: {error.digest}</span> : null}
        </p>
        <button type="button" onClick={reset} className="mt-4 rounded bg-ink px-3 py-1.5 text-sm font-semibold text-sheet">
          Reload
        </button>
      </div>
    </main>
  );
}
