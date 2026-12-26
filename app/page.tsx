export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-page text-ink">
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex w-full max-w-[1280px] items-center justify-between px-4 py-4 sm:px-6">
          <span className="text-[18px] font-semibold tracking-tight text-ink">
            Ripple
          </span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col px-4 py-8 sm:px-6">
        <section className="rounded-lg border border-line bg-card p-6 sm:p-8">
          <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-ink">
            Ripple
          </h1>
          <p className="mt-2 max-w-2xl text-[16px] leading-6 text-quiet">
            See how a news event may affect your business, with a source behind
            every link.
          </p>
        </section>
      </main>

      <footer className="border-t border-line bg-card">
        <div className="mx-auto w-full max-w-[1280px] px-4 py-4 sm:px-6">
          <p className="text-[14px] leading-5 text-quiet">
            Based on public sources. Not financial advice.
          </p>
        </div>
      </footer>
    </div>
  );
}
