export function formatDuration(ms: number | null | undefined): string {
  if (ms == null || Number.isNaN(ms)) return "—";
  if (ms < 1000) return `${Math.max(0, Math.round(ms))} ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${Math.round(seconds % 60)}s`;
}

export function liveElapsed(started: string | null, now: number, finalMs: number | null, status: string): string {
  if (status === "completed" || status === "failed") return formatDuration(finalMs);
  if (!started) return "Waiting";
  const stamp = Date.parse(started);
  if (Number.isNaN(stamp)) return "—";
  return formatDuration(now - stamp);
}

export function formatWhen(iso: string): string {
  const stamp = Date.parse(iso);
  if (Number.isNaN(stamp)) return iso;
  return new Date(stamp).toLocaleString();
}

export function modelLabel(model: string): string {
  if (model === "flux_schnell") return "FLUX.1 Schnell";
  if (model === "sdxl") return "SDXL";
  return model;
}

export function mb(value: number | null): string {
  if (value == null) return "—";
  if (value >= 1024) return `${(value / 1024).toFixed(1)} GB`;
  return `${value} MB`;
}
