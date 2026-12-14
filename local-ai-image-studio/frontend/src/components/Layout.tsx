import type { ReactNode } from "react";
import type { GpuReport, Health, UpdateInfo } from "../types";
import { mb } from "../format";

const NAV = [
  ["/", "Generate"],
  ["/gallery", "Gallery"],
  ["/history", "History"],
  ["/prompts", "Prompts"],
  ["/settings", "Settings"],
] as const;

type Props = {
  route: string;
  health: Health | null;
  gpu: GpuReport | null;
  dryRun: boolean;
  lowVram: boolean;
  offline: boolean;
  update: UpdateInfo | null;
  children: ReactNode;
};

export function Layout({ route, health, gpu, dryRun, lowVram, offline, update, children }: Props) {
  const used = gpu?.vram_used_mb ?? 0;
  const total = gpu?.vram_total_mb ?? 0;
  const pct = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;
  return (
    <div className="min-h-screen">
      <div className="mx-auto grid min-h-screen max-w-[1440px] grid-cols-1 md:grid-cols-[220px_1fr]">
        <aside className="border-b border-line bg-panel/80 px-4 py-5 md:border-b-0 md:border-r">
          <div className="mb-8">
            <p className="text-[11px] uppercase tracking-[0.22em] text-amber">On this PC</p>
            <h1 className="mt-1 text-xl leading-tight text-cream">Local AI Image Studio</h1>
          </div>
          <nav className="flex flex-wrap gap-2 md:flex-col">
            {NAV.map(([path, label]) => {
              const active = path === "/" ? route === "/" : route.startsWith(path);
              return (
                <a
                  key={path}
                  href={`#${path === "/" ? "/" : path}`}
                  className={`rounded-md px-3 py-2 text-sm ${active ? "bg-ink text-amber" : "text-cream/80 hover:text-cream"}`}
                >
                  {label}
                </a>
              );
            })}
          </nav>
          <footer className="mt-8 hidden text-xs leading-5 text-mute md:block">
            <p>{health ? `v${health.version}` : "API offline"}</p>
            <UpdateLine update={update} />
          </footer>
        </aside>
        <div className="flex min-w-0 flex-col">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
            <GpuBar gpu={gpu} pct={pct} lowVram={lowVram} />
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {dryRun && (
                <span className="rounded-full border border-clay px-2 py-1 text-clay">Dry-run — not a model</span>
              )}
              {lowVram && (
                <span className="rounded-full border border-amber/70 px-2 py-1 text-amber">Low-VRAM</span>
              )}
              {gpu?.profile === "8gb" && (
                <span className="rounded-full border border-line px-2 py-1 text-mute">8 GB profile</span>
              )}
            </div>
          </header>
          {offline && (
            <p className="border-b border-clay/40 bg-clay/10 px-5 py-2 text-sm text-cream">
              The local API is not running on port 8765. Launch the Electron shell, or start the Python backend, then reload.
            </p>
          )}
          <main className="min-w-0 flex-1 px-5 py-5">{children}</main>
        </div>
      </div>
    </div>
  );
}

function GpuBar({ gpu, pct, lowVram }: { gpu: GpuReport | null; pct: number; lowVram: boolean }) {
  if (!gpu) {
    return <p className="text-sm text-mute">Checking the GPU…</p>;
  }
  if (!gpu.available) {
    return (
      <p className="max-w-xl text-sm text-mute" title={gpu.error || ""}>
        No NVIDIA GPU reported. {lowVram ? "Low-VRAM limits stay on." : ""} {gpu.error}
      </p>
    );
  }
  return (
    <div className="min-w-[240px] flex-1">
      <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
        <span>{gpu.name}</span>
        <span className="font-mono text-xs text-mute">
          {mb(gpu.vram_used_mb)} / {mb(gpu.vram_total_mb)}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-ink">
        <div className="h-full bg-amber" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function UpdateLine({ update }: { update: UpdateInfo | null }) {
  if (!update) return <p>Update check…</p>;
  if (update.update_available && update.latest) return <p>Update {update.latest} is available.</p>;
  if (update.offline) return <p>Update check skipped. Offline.</p>;
  if (!update.checked) return <p>{update.message || "Updates not configured."}</p>;
  return <p>Up to date.</p>;
}
