"use client";

import { Ascii } from "ascii.rest/react";
import * as notFound from "ascii.rest/pieces/not-found";

export default function NotFoundAscii() {
  return (
    <Ascii
      piece={notFound}
      label="404 page not found"
      className="select-none whitespace-pre font-mono text-[clamp(0.42rem,2.1vw,0.95rem)] leading-[1.15] text-foreground"
    />
  );
}
