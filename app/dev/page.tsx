import { notFound } from "next/navigation";
import {
  LINK_STATUS_ORDER,
  LINK_STATUS_STYLES,
  StatusLabel,
} from "@/components/status-label";
import { DevMapPreview } from "./dev-map-preview";
import { DevStatesPreview } from "./dev-states-preview";

export default function DevPreviewPage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  return (
    <div className="flex min-h-screen flex-col bg-page text-ink">
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex w-full max-w-[1280px] items-center justify-between px-4 py-4 sm:px-6">
          <span className="text-[18px] font-semibold tracking-tight text-ink">
            Ripple
          </span>
          <span className="text-[14px] font-medium text-quiet">
            Development preview
          </span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-8 px-4 py-8 sm:px-6">
        <section className="rounded-lg border border-line bg-card p-6 sm:p-8">
          <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-ink">
            Status labels
          </h1>
          <p className="mt-2 text-[16px] leading-6 text-quiet">
            Each label combines a word, a line weight and pattern, and colour so
            it stays clear without relying on colour alone.
          </p>

          <div className="mt-6 overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-line text-[14px] font-semibold text-quiet">
                  <th className="py-2 pr-4">Default label</th>
                  <th className="py-2 pr-4">Map label</th>
                  <th className="py-2">Line style</th>
                </tr>
              </thead>
              <tbody>
                {LINK_STATUS_ORDER.map((status) => (
                  <tr key={status} className="border-b border-line last:border-b-0">
                    <td className="py-4 pr-4">
                      <StatusLabel status={status} />
                    </td>
                    <td className="py-4 pr-4">
                      <StatusLabel status={status} compact />
                    </td>
                    <td className="py-4 text-[14px] text-quiet">
                      {LINK_STATUS_STYLES[status].lineDescription}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-lg border border-line bg-card p-6 sm:p-8">
          <h2 className="text-[18px] font-semibold leading-7 text-ink">
            Greyscale check
          </h2>
          <p className="mt-2 text-[16px] leading-6 text-quiet">
            The same five labels with colour removed.
          </p>
          <div className="mt-4 flex flex-wrap gap-6 grayscale">
            {LINK_STATUS_ORDER.map((status) => (
              <StatusLabel key={status} status={status} />
            ))}
          </div>
        </section>

        <DevMapPreview />
        <DevStatesPreview />
      </main>
    </div>
  );
}
