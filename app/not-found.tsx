import Link from "next/link";
import NotFoundAscii from "@/components/NotFoundAscii";

export default function NotFound() {
  return (
    <main className="relative flex flex-1 flex-col items-center justify-center overflow-y-auto overflow-x-hidden bg-background px-4 py-12">
      <NotFoundAscii />
      <Link
        href="/"
        className="mt-8 inline-flex items-center gap-2 rounded-md border border-foreground/15 bg-foreground/5 px-5 py-2.5 font-mono text-sm text-foreground transition-colors duration-150 hover:border-[#6A00FF] hover:bg-[#6A00FF] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A00FF]"
      >
        <span aria-hidden>←</span> back to home
      </Link>
    </main>
  );
}
