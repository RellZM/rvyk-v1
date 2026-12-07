import WorkClient from "@/components/work/WorkClient";
import { DEFAULT_WORK_ITEMS } from "@/components/work/workItems";

export const metadata = { title: "work" };

export default function WorkPage() {
  return (
    <>
      {/* SSR Image Preload directives so browser loads hero assets immediately */}
      {DEFAULT_WORK_ITEMS.slice(0, 4).map((item) => (
        <link key={item.src} rel="preload" as="image" href={item.src} />
      ))}
      <WorkClient items={DEFAULT_WORK_ITEMS} />
    </>
  );
}
