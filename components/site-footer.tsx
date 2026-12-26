import { Logo } from "@/components/icons";

export function SiteFooter() {
  return (
    <footer className="on-blue mt-auto bg-night text-card">
      <div className="shell flex flex-col gap-4 py-10 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2.5 text-[20px] font-extrabold tracking-tight">
          <Logo className="h-8 w-8" />
          <span className="pt-0.5">Ripple</span>
        </p>
        <p className="max-w-[56ch] text-[16px] leading-6 text-card/80 sm:text-right">
          Evidence comes from public web sources, found with the You.com APIs. Ripple shows
          possible effects, never a forecast or financial advice.
        </p>
      </div>
    </footer>
  );
}
