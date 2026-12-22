"use client";

import { useEffect, useRef, type ReactNode } from "react";

export default function DisclosureMenu({ className, children }: { className: string; children: ReactNode }) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const element = menu.current!;
    function closeOutside(event: Event) {
      if (element.open && !event.composedPath().includes(element)) element.open = false;
    }
    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      document.removeEventListener("focusin", closeOutside);
    };
  }, []);

  return <details ref={menu} className={className} onKeyDown={event => {
    if (event.key === "Escape" && event.currentTarget.open) {
      event.stopPropagation();
      event.currentTarget.open = false;
      event.currentTarget.querySelector("summary")?.focus();
    }
  }} onClick={event => {
    if ((event.target as Element).closest?.("a")) event.currentTarget.open = false;
  }}>{children}</details>;
}
