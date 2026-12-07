import Image from "next/image";
import Link from "next/link";
import Hero from "@/components/Hero";
import Mascot from "@/components/Mascot";
import PixelBorder from "@/components/PixelBorder";
import SewerGate from "@/components/SewerGate";
import { DEFAULT_WORK_ITEMS } from "@/components/work/workItems";

const linkClass =
  "inline-flex items-center gap-1.5 rounded font-mono text-sm text-[#b47cff] in-data-[theme=light]:text-[#6A00FF] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF]";

export default function Home() {
  return (
    <section className="relative flex-1 overflow-y-auto overflow-x-hidden bg-background motion-safe:scroll-smooth">
      <Hero />

      <SewerGate>
        <div className="relative">
          <PixelBorder side="left" />
          <PixelBorder side="right" />

          <div id="intro" className="mx-auto flex max-w-5xl 2xl:max-w-7xl flex-col items-center gap-14 px-6 pt-16 pb-16 sm:flex-row sm:items-center sm:justify-between sm:gap-10 sm:px-10 sm:py-24">
            <div className="reveal max-w-xl">
              <h2 className="text-4xl font-extrabold tracking-tight sm:text-5xl">
                hi, i&apos;m rel<span className="text-[#6A00FF]">.</span>
              </h2>
              <p className="mt-5 text-[0.9375rem] leading-8 text-foreground/85">
                Yo, I&apos;m Rel or Rvyk, just your average student in Surabaya obsessed with two things: building stuff for
                the web and hacking away at CTF challenges. By day I&apos;m tinkering with frontend, making the UI smooth and
                fun to use. Once night hits, I could be deep in a forensics challenge, losing track of time completely.
              </p>
              <Link href="/about" className={`mt-6 ${linkClass}`}>
                more about me <span aria-hidden>→</span>
              </Link>
            </div>
            <div className="reveal">
              <Mascot />
            </div>
          </div>

          <div className="mx-auto max-w-5xl px-6 pb-20 sm:px-10 2xl:max-w-7xl">
            <div className="reveal flex items-baseline justify-between gap-4">
              <h2 className="text-4xl font-extrabold tracking-tight sm:text-5xl">
                work<span className="text-[#6A00FF]">.</span>
              </h2>
              <Link href="/work" className={linkClass}>
                see all work <span aria-hidden>→</span>
              </Link>
            </div>
            <ul className="mt-8 grid gap-6 sm:grid-cols-3">
              {DEFAULT_WORK_ITEMS.slice(0, 3).map((item) => (
                <li key={item.src} className="reveal">
                  <a
                    href={item.href}
                    target="_blank"
                    rel="noreferrer"
                    className="group block h-full overflow-hidden rounded-xl border border-foreground/10 bg-background transition-colors duration-150 hover:border-[#6A00FF]/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF]"
                  >
                    <div className="relative aspect-[16/10] overflow-hidden">
                      <Image
                        src={item.src}
                        alt=""
                        fill
                        sizes="(min-width: 1536px) 20vw, (min-width: 1024px) 300px, (min-width: 640px) 33vw, 100vw"
                        className="object-cover transition-transform duration-300 ease-out group-hover:scale-105 motion-reduce:transition-none"
                        style={{ objectPosition: `${50 + (item.alignX ?? 0) * 50}% 50%` }}
                      />
                    </div>
                    <div className="p-4">
                      <h3 className="font-bold tracking-tight">{item.title}</h3>
                      <p className="mt-0.5 font-mono text-xs text-foreground/60">{item.subtitle}</p>
                      <p className="mt-3 text-sm leading-6 text-foreground/75">{item.description}</p>
                    </div>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </SewerGate>
    </section>
  );
}
