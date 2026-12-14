import { useEffect, useState } from "react";
import { api } from "../api";
import { MetadataDialog } from "../components/MetadataDialog";
import { formatDuration, formatWhen, modelLabel } from "../format";
import type { ImageRecord, JobStatus } from "../types";

export function HistoryPage() {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [images, setImages] = useState<ImageRecord[]>([]);
  const [jobs, setJobs] = useState<JobStatus[]>([]);
  const [open, setOpen] = useState<ImageRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let stop = false;
    async function load() {
      try {
        const [history, recent] = await Promise.all([
          api<{ images: ImageRecord[] }>(`/history?limit=100&q=${encodeURIComponent(search)}`),
          api<{ jobs: JobStatus[] }>("/jobs?limit=20"),
        ]);
        if (stop) return;
        setImages(history.images);
        setJobs(recent.jobs);
        setError(null);
      } catch (err) {
        if (!stop) setError(err instanceof Error ? err.message : "Could not load history.");
      }
    }
    void load();
    return () => {
      stop = true;
    };
  }, [search]);

  return (
    <section className="space-y-6">
      <div>
        <h2 className="text-2xl">History</h2>
        <label className="label mt-3" htmlFor="search">
          Search prompts, models, or seeds
        </label>
        <input id="search" className="field max-w-xl" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ceramic cup" />
      </div>
      {error && <p className="text-sm text-clay">{error}</p>}
      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-panel text-xs uppercase tracking-[0.12em] text-mute">
            <tr>
              <th className="px-3 py-2 font-normal">When</th>
              <th className="px-3 py-2 font-normal">Prompt</th>
              <th className="px-3 py-2 font-normal">Model</th>
              <th className="px-3 py-2 font-normal">Size</th>
              <th className="px-3 py-2 font-normal">Seed</th>
              <th className="px-3 py-2 font-normal">Time</th>
            </tr>
          </thead>
          <tbody>
            {images.length === 0 && (
              <tr>
                <td className="px-3 py-6 text-mute" colSpan={6}>
                  Nothing matches.
                </td>
              </tr>
            )}
            {images.map((image) => (
              <tr key={image.id} className="cursor-pointer border-t border-line hover:bg-panel" onClick={() => setOpen(image)}>
                <td className="px-3 py-2 text-mute">{formatWhen(image.created_at)}</td>
                <td className="max-w-md truncate px-3 py-2">{image.prompt || image.mode}</td>
                <td className="px-3 py-2">{modelLabel(image.model)}{image.dry_run ? " · dry-run" : ""}</td>
                <td className="px-3 py-2 font-mono text-xs">{image.width}×{image.height}</td>
                <td className="px-3 py-2 font-mono text-xs">{image.seed}</td>
                <td className="px-3 py-2">{formatDuration(image.duration_ms)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <h3 className="mb-2 text-sm uppercase tracking-[0.14em] text-mute">Recent jobs</h3>
        <ul className="space-y-2">
          {jobs.map((job) => (
            <li key={job.job_id} className="rounded-md border border-line px-3 py-2 text-sm">
              <span className="text-cream">{job.status}</span>
              <span className="text-mute"> · {formatWhen(job.created_at)} · {formatDuration(job.duration_ms)}</span>
              {job.error && <p className="text-clay">{job.error}</p>}
            </li>
          ))}
          {jobs.length === 0 && <li className="text-sm text-mute">No jobs yet.</li>}
        </ul>
      </div>
      {open && (
        <MetadataDialog
          image={open}
          onClose={() => setOpen(null)}
          onDeleted={(id) => {
            setImages((current) => current.filter((item) => item.id !== id));
            setOpen(null);
          }}
        />
      )}
    </section>
  );
}
