"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const LINKS = [
  { href: "/", label: "Check a job" },
  { href: "/board", label: "Application board" },
  { href: "/copilot", label: "Copilot" },
];

export default function Nav() {
  const path = usePathname();
  const [mode, setMode] = useState<string>("");
  useEffect(() => {
    fetch("/api/status").then((r) => r.json()).then((s) => setMode(s.mode)).catch(() => {});
  }, []);
  return (
    <nav className="nav" aria-label="Main">
      <span className="brand">ReadyHire</span>
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} aria-current={path === l.href ? "page" : undefined}>
          {l.label}
        </Link>
      ))}
      {mode && (
        <span className="mode tag" title={mode === "demo" ? "Synthetic data, no cost" : "Real Crustdata lookups, costs credits"}>
          {mode === "demo" ? "Demo data" : "Live data"}
        </span>
      )}
    </nav>
  );
}
