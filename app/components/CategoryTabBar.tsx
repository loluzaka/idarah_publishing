"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export interface CategoryTab {
  id: string;
  title: string;
  count: number;
  anchor: string;
}

interface CategoryTabBarProps {
  categories: CategoryTab[];
  topAnchorId: string;
  deepLinkId?: string;
  className?: string;
}

const PALETTE = [
  { dot: "bg-amber-700", inactive: "bg-amber-50 border-amber-200 text-amber-950", active: "bg-amber-700 border-amber-700 text-white" },
  { dot: "bg-emerald-700", inactive: "bg-emerald-50 border-emerald-200 text-emerald-950", active: "bg-emerald-700 border-emerald-700 text-white" },
  { dot: "bg-teal-700", inactive: "bg-teal-50 border-teal-200 text-teal-950", active: "bg-teal-700 border-teal-700 text-white" },
  { dot: "bg-orange-700", inactive: "bg-orange-50 border-orange-200 text-orange-950", active: "bg-orange-700 border-orange-700 text-white" },
  { dot: "bg-slate-600", inactive: "bg-slate-50 border-slate-200 text-slate-900", active: "bg-slate-700 border-slate-700 text-white" },
  { dot: "bg-rose-800", inactive: "bg-rose-50 border-rose-200 text-rose-950", active: "bg-rose-800 border-rose-800 text-white" },
  { dot: "bg-yellow-700", inactive: "bg-yellow-50 border-yellow-200 text-yellow-950", active: "bg-yellow-700 border-yellow-700 text-white" },
  { dot: "bg-cyan-800", inactive: "bg-cyan-50 border-cyan-200 text-cyan-950", active: "bg-cyan-800 border-cyan-800 text-white" },
];

export default function CategoryTabBar({
  categories,
  topAnchorId,
  deepLinkId,
  className = "",
}: CategoryTabBarProps) {
  const [activeAnchor, setActiveAnchor] = useState("__all");
  const railRef = useRef<HTMLDivElement>(null);
  const suppressSpyRef = useRef(false);
  const deepLinkTimeoutRef = useRef<number | null>(null);

  const paletteByAnchor = useMemo(() => {
    const map = new Map<string, (typeof PALETTE)[number]>();
    categories.forEach((category, index) => map.set(category.anchor, PALETTE[index % PALETTE.length]));
    return map;
  }, [categories]);

  useEffect(() => {
    if (!deepLinkId) return;
    suppressSpyRef.current = true;
    if (deepLinkTimeoutRef.current) window.clearTimeout(deepLinkTimeoutRef.current);
    deepLinkTimeoutRef.current = window.setTimeout(() => {
      suppressSpyRef.current = false;
    }, 4000);
    return () => {
      if (deepLinkTimeoutRef.current) window.clearTimeout(deepLinkTimeoutRef.current);
    };
  }, [deepLinkId]);

  useEffect(() => {
    if (categories.length === 0) return;
    const elements = categories
      .map((category) => document.getElementById(category.anchor))
      .filter((element): element is HTMLElement => !!element);

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (suppressSpyRef.current) return;
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => Math.abs(a.boundingClientRect.top) - Math.abs(b.boundingClientRect.top));
        if (!visible.length) return;
        const anchor = visible[0].target.id;
        setActiveAnchor(anchor);
        const tab = railRef.current?.querySelector<HTMLElement>(`[data-category-anchor="${CSS.escape(anchor)}"]`);
        if (tab && railRef.current) {
          const railRect = railRef.current.getBoundingClientRect();
          const tabRect = tab.getBoundingClientRect();
          if (tabRect.left < railRect.left || tabRect.right > railRect.right) {
            railRef.current.scrollTo({
              left: railRef.current.scrollLeft + tabRect.left - railRect.left - 24,
              behavior: "smooth",
            });
          }
        }
      },
      {
        rootMargin: "-170px 0px -55% 0px",
        threshold: [0.05, 0.2, 0.5],
      }
    );

    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [categories]);

  useEffect(() => {
    const updateAtTop = () => {
      if (window.scrollY < 180) setActiveAnchor("__all");
    };
    window.addEventListener("scroll", updateAtTop, { passive: true });
    return () => window.removeEventListener("scroll", updateAtTop);
  }, []);

  const scrollToCategory = (anchor: string) => {
    suppressSpyRef.current = true;
    setActiveAnchor(anchor);
    if (anchor === "__all") {
      const topElement = document.getElementById(topAnchorId);
      if (topElement) topElement.scrollIntoView({ behavior: "smooth", block: "start" });
      else window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    window.setTimeout(() => {
      suppressSpyRef.current = false;
    }, 700);
  };

  const scrollRail = (direction: -1 | 1) => {
    railRef.current?.scrollBy({ left: direction * 260, behavior: "smooth" });
  };

  return (
    <div
      className="sticky top-[116px] lg:top-[160px] z-40 border-b border-[#1A1A1A]/10 bg-[#FBFBFA]/95 backdrop-blur-md"
      aria-label="Category navigation"
    >
      <div className="max-w-7xl mx-auto flex items-center gap-1 px-3 sm:px-6 py-2">
        <button
          type="button"
          onClick={() => scrollRail(-1)}
          aria-label="Scroll categories left"
          className="hidden md:inline-flex h-8 w-8 flex-shrink-0 items-center justify-center border border-[#1A1A1A]/10 bg-white text-[#1A1A1A]/60 rounded-full hover:text-[#7D5A34]"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div
          ref={railRef}
          className="flex flex-1 gap-2 overflow-x-auto scroll-smooth flex-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <button
            type="button"
            data-category-anchor="__all"
            onClick={() => scrollToCategory("__all")}
            aria-current={activeAnchor === "__all" ? "page" : undefined}
            className={`inline-flex h-9 flex-shrink-0 items-center gap-2 rounded-full border px-3.5 font-sans text-[10px] font-bold uppercase tracking-wider transition-all ${
              activeAnchor === "__all"
                ? "border-[#1A1A1A] bg-[#1A1A1A] text-white"
                : "border-[#1A1A1A]/15 bg-white text-[#1A1A1A]/75 hover:border-[#7D5A34]/40"
            }`}
          >
            All Categories
          </button>
          {categories.map((category) => {
            const palette = paletteByAnchor.get(category.anchor) ?? PALETTE[0];
            const active = activeAnchor === category.anchor;
            return (
              <button
                key={category.id}
                type="button"
                data-category-anchor={category.anchor}
                onClick={() => scrollToCategory(category.anchor)}
                aria-current={active ? "page" : undefined}
                className={`inline-flex h-9 flex-shrink-0 items-center gap-2 rounded-full border px-3.5 font-sans text-[10px] font-bold uppercase tracking-wider transition-all ${
                  active ? palette.active : palette.inactive
                }`}
              >
                {active && <span className={`h-1.5 w-1.5 rounded-full ${active ? "bg-white" : palette.dot}`} />}
                <span className="whitespace-nowrap">{category.title}</span>
                <span
                  className={`inline-flex min-w-5 h-5 items-center justify-center rounded-full px-1 text-[9px] ${
                    active ? "bg-white/20 text-white" : "bg-white/70 text-current"
                  }`}
                >
                  {category.count}
                </span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => scrollRail(1)}
          aria-label="Scroll categories right"
          className="hidden md:inline-flex h-8 w-8 flex-shrink-0 items-center justify-center border border-[#1A1A1A]/10 bg-white text-[#1A1A1A]/60 rounded-full hover:text-[#7D5A34]"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
