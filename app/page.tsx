import { RippleApp } from "@/components/ripple-app";
import { getSavedBakeryRun } from "@/lib/client/saved-run";

export default function Home() {
  const savedRun = getSavedBakeryRun();
  return <RippleApp savedRun={savedRun} />;
}
