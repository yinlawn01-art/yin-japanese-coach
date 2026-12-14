import { useEffect, useState, type FormEvent } from "react";
import { api, saveSettings } from "../api";
import type { GpuReport, Settings } from "../types";

type Props = {
  gpu: GpuReport | null;
  onSaved: (settings: Settings) => void;
};

export function SettingsPage({ gpu, onSaved }: Props) {
  const [form, setForm] = useState<Settings | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api<Settings>("/settings")
      .then(setForm)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load settings."));
  }, []);

  function patch<K extends keyof Settings>(key: K, value: Settings[K]) {
    setForm((current) => (current ? { ...current, [key]: value } : current));
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    setError(null);
    setMessage(null);
    try {
      const saved = await saveSettings(form);
      setForm(saved);
      onSaved(saved);
      setMessage("Saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save settings.");
    }
  }

  if (!form) {
    return <p className="text-sm text-mute">{error || "Loading settings…"}</p>;
  }

  return (
    <form className="max-w-2xl space-y-5" onSubmit={(event) => void onSubmit(event)}>
      <div>
        <h2 className="text-2xl">Settings</h2>
        <p className="mt-1 text-sm text-mute">
          ComfyUI stays on this computer. Point the URL at it. Model files are downloaded by you into ComfyUI’s folders — this app does not ship weights and does not call a paid image API.
        </p>
      </div>
      <label className="block">
        <span className="label">ComfyUI URL</span>
        <input className="field font-mono" value={form.comfyui_url} onChange={(event) => patch("comfyui_url", event.target.value)} />
      </label>
      <label className="block">
        <span className="label">Launch flags for an 8 GB GPU</span>
        <input className="field font-mono" value={form.comfy_launch_flags} onChange={(event) => patch("comfy_launch_flags", event.target.value)} />
        <span className="mt-1 block text-xs text-mute">Shown as a reminder. Start ComfyUI yourself with these flags. The app does not launch ComfyUI.</span>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <Toggle label="Low-VRAM mode" hint="Tiled VAE, batch of one at 1024, FLUX capped at 768." checked={form.low_vram} onChange={(value) => patch("low_vram", value)} />
        <Toggle label="Allow resolution override" hint="Still refuses a long edge past 1536." checked={form.allow_resolution_override} onChange={(value) => patch("allow_resolution_override", value)} />
        <Toggle label="Dry-run" hint="Labeled placeholders for UI work. Off by default. No model runs." checked={form.dry_run} onChange={(value) => patch("dry_run", value)} />
      </div>
      <fieldset className="space-y-3">
        <legend className="label">Checkpoint file names</legend>
        <Field label="SDXL checkpoint" value={form.checkpoint_sdxl} onChange={(value) => patch("checkpoint_sdxl", value)} />
        <Field label="FLUX UNet (fp8)" value={form.checkpoint_flux} onChange={(value) => patch("checkpoint_flux", value)} />
        <Field label="CLIP-L" value={form.clip_l} onChange={(value) => patch("clip_l", value)} />
        <Field label="T5 (fp8)" value={form.t5} onChange={(value) => patch("t5", value)} />
        <Field label="FLUX VAE" value={form.flux_vae} onChange={(value) => patch("flux_vae", value)} />
        <Field label="Upscale model" value={form.upscale_model} onChange={(value) => patch("upscale_model", value)} />
      </fieldset>
      <fieldset className="space-y-3">
        <legend className="label">Update check</legend>
        <Field label="Version URL (optional JSON with a version field)" value={form.update_check_url} onChange={(value) => patch("update_check_url", value)} />
        <Field label="GitHub repo (optional owner/name)" value={form.github_repo} onChange={(value) => patch("github_repo", value)} />
        <p className="text-xs text-mute">If both are empty, nothing is contacted. A failed check stays quiet.</p>
      </fieldset>
      <div className="rounded-md border border-line bg-panel p-3 text-sm text-mute">
        <p className="text-cream">GPU</p>
        {gpu?.available ? (
          <p className="mt-1">
            {gpu.name} · driver {gpu.driver} · {gpu.vram_total_mb} MB total via {gpu.source}
          </p>
        ) : (
          <p className="mt-1">{gpu?.error || "No report yet."}</p>
        )}
      </div>
      {form.dry_run && <p className="text-sm text-clay">Dry-run is on. Generate will not call ComfyUI.</p>}
      {error && <p className="text-sm text-clay">{error}</p>}
      {message && <p className="text-sm text-amber">{message}</p>}
      <button className="btn btn-primary" type="submit">
        Save settings
      </button>
    </form>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <input className="field font-mono" value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="rounded-md border border-line px-3 py-3 text-sm">
      <span className="flex items-center gap-2">
        <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
        {label}
      </span>
      <span className="mt-1 block text-xs text-mute">{hint}</span>
    </label>
  );
}
