import Hero from "@/components/Hero";
import { DEFAULT_WORK_ITEMS } from "@/components/work/workItems";

export default function Home() {
  const topProjects = DEFAULT_WORK_ITEMS.slice(0, 3);

  return (
    <main className="relative flex-1 bg-background">
      {topProjects.map((item) => (
        <link key={item.src} rel="preload" as="image" href={item.src} />
      ))}
      <Hero items={topProjects} />
    </main>
  );
}
