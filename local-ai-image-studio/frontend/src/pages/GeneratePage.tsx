import { useEffect, useRef, useState } from "react";
import { ApiError, api, fileUrl, generate, uploadImage } from "../api";
import { useDraft } from "../draft";
import { liveElapsed, modelLabel } from "../format";
import type { Health, ImageRecord, JobStatus, ModelId, Mode, Settings } from "../types";

type Props = {
  health: Health | null;
  settings: Settings | null;
};

const PRESETS = [512, 768, 1024] as const;

export function GeneratePage({ health, settings }: Props) {
  const { draft } = useDraft();
  const [prompt, setPrompt] = useState("");
  const [negative, setNegative] = useState("blurry, low detail, watermark, text, deformed anatomy");
  const [model, setModel] = useState<ModelId>("sdxl");
  const [mode, setMode] = useState<Mode>("text2img");
  const [width, setWidth] = useState(768);
  const [height, setHeight] = useState(768);
  const [steps, setSteps] = useState(28);
  const [cfg, setCfg] = useState(6.5);
  const [seed, setSeed] = useState(0);
  const [randomSeed, setRandomSeed] = useState(true);
  const [batch, setBatch] = useState(1);
  const [denoise, setDenoise] = useState(0.55);
  const [loraName, setLoraName] = useState("");
  const [loraStrength, setLoraStrength] = useState(0.8);
  const [controlName, setControlName] = useState("");
  const [controlStrength, setControlStrength] = useState(0.7);
  const [upload, setUpload] = useState<{ id: number; url: string; name: string } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [job, setJob] = useState<JobStatus | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const stageRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!draft.nonce) return;
    setPrompt(draft.prompt);
    setNegative(draft.negative_prompt);
  }, [draft]);

  useEffect(() => {
    if (!job || job.status === "completed" || job.status === "failed") return;
    let stop = false;
    const timer = window.setInterval(() => setNow(Date.now()), 200);
    async function poll() {
      if (stop || !job) return;
      try {
        const next = await api<JobStatus>(`/status/${job.job_id}`);
        if (!stop) setJob(next);
      } catch {
        /* The next tick will try again. */
      }
    }
    const loop = window.setInterval(() => void poll(), 400);
    return () => {
      stop = true;
      window.clearInterval(timer);
      window.clearInterval(loop);
    };
  }, [job?.job_id, job?.status]);

  useEffect(() => {
    if (!job?.job_id) return;
    stageRef.current?.scrollIntoView({ block: "start" });
  }, [job?.job_id]);

  function chooseModel(next: ModelId) {
    setModel(next);
    if (next === "flux_schnell") {
      setSteps(4);
      setCfg(1);
      setMode("text2img");
      if (width > 768) setWidth(768);
      if (height > 768) setHeight(768);
    } else if (steps === 4) {
      setSteps(28);
      setCfg(6.5);
    }
  }

  async function takeFile(file: File) {
    setError(null);
    try {
      const saved = await uploadImage(file);
      setUpload({ id: saved.id, url: saved.url, name: saved.original_name });
      if (mode === "text2img") setMode("img2img");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    }
  }

  async function onGenerate() {
    setBusy(true);
    setError(null);
    setErrorCode(null);
    setNotes([]);
    try {
      const result = await generate({
        prompt,
        negative_prompt: negative,
        model,
        mode,
        width,
        height,
        steps,
        cfg,
        seed,
        random_seed: randomSeed,
        batch,
        denoise,
        init_image_id: upload?.id ?? null,
        lora_name: loraName || null,
        lora_strength: loraStrength,
        controlnet_name: controlName || null,
        controlnet_strength: controlStrength,
      });
      setNotes(result.adjusted.notes);
      setJob({
        job_id: result.job_id,
        status: "queued",
        progress: 0,
        stage: "queued",
        error: null,
        error_code: null,
        queue_position: 1,
        created_at: new Date().toISOString(),
        started_at: null,
        finished_at: null,
        duration_ms: null,
        params: { notes: result.adjusted.notes },
        images: [],
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setErrorCode(err.code);
      } else {
        setError(err instanceof Error ? err.message : "Generate failed.");
      }
    } finally {
      setBusy(false);
    }
  }

  const dryRun = settings?.dry_run ?? health?.dry_run ?? false;
  const showComfyHelp = errorCode === "comfyui_unavailable" || (health != null && !health.comfyui && !dryRun);
  const running = job != null && job.status !== "completed" && job.status !== "failed";
  const images: ImageRecord[] = job?.images ?? [];

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
      <section className="space-y-4">
        <div>
          <label className="label" htmlFor="prompt">
            Prompt
          </label>
          <textarea id="prompt" className="field min-h-28" value={prompt} onChange={(event) => setPrompt(event.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="negative">
            Negative prompt
          </label>
          <textarea id="negative" className="field min-h-16" value={negative} onChange={(event) => setNegative(event.target.value)} />
          {model === "flux_schnell" && (
            <p className="mt-1 text-xs text-mute">FLUX.1 Schnell ignores the negative prompt and runs at CFG 1.</p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="label">Model</span>
            <select className="field" value={model} onChange={(event) => chooseModel(event.target.value as ModelId)}>
              <option value="sdxl">SDXL (default)</option>
              <option value="flux_schnell">FLUX.1 Schnell (optional)</option>
            </select>
          </label>
          <label className="block">
            <span className="label">Mode</span>
            <select
              className="field"
              value={mode}
              onChange={(event) => setMode(event.target.value as Mode)}
              disabled={model === "flux_schnell"}
            >
              <option value="text2img">Text to image</option>
              <option value="img2img">Image to image</option>
              <option value="upscale">Upscale</option>
            </select>
          </label>
        </div>
        <div>
          <span className="label">Resolution</span>
          <div className="mb-2 flex gap-2">
            {PRESETS.map((edge) => (
              <button
                key={edge}
                type="button"
                className={`btn ${width === edge && height === edge ? "btn-primary" : ""}`}
                onClick={() => {
                  setWidth(edge);
                  setHeight(edge);
                }}
              >
                {edge}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="label">Width</span>
              <input className="field" type="number" min={64} max={2048} step={64} value={width} onChange={(event) => setWidth(Number(event.target.value))} />
            </label>
            <label className="block">
              <span className="label">Height</span>
              <input className="field" type="number" min={64} max={2048} step={64} value={height} onChange={(event) => setHeight(Number(event.target.value))} />
            </label>
          </div>
          <p className="mt-2 text-xs text-mute">768 square is the comfortable default on an 8 GB card. 1024 is available and tighter.</p>
        </div>
        <Slider label="Steps" value={steps} min={1} max={model === "flux_schnell" ? 8 : 40} step={1} onChange={setSteps} />
        <Slider label="CFG" value={cfg} min={1} max={12} step={0.5} onChange={setCfg} />
        <div className="grid grid-cols-[1fr_auto] items-end gap-3">
          <label className="block">
            <span className="label">Seed</span>
            <input className="field font-mono" type="number" min={0} disabled={randomSeed} value={seed} onChange={(event) => setSeed(Number(event.target.value))} />
          </label>
          <label className="mb-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={randomSeed} onChange={(event) => setRandomSeed(event.target.checked)} />
            Random
          </label>
        </div>
        <label className="block">
          <span className="label">Images in this batch</span>
          <input className="field" type="number" min={1} max={8} value={batch} onChange={(event) => setBatch(Number(event.target.value))} />
          <span className="mt-1 block text-xs text-mute">They run one at a time. The 8 GB profile still caps how many you can queue at 768 and 1024.</span>
        </label>
        <DropZone
          dragOver={dragOver}
          upload={upload}
          onDrag={(over) => setDragOver(over)}
          onFile={(file) => void takeFile(file)}
          onClear={() => setUpload(null)}
        />
        <details className="rounded-md border border-line px-3 py-2">
          <summary className="cursor-pointer text-sm text-mute">LoRA, ControlNet, denoise</summary>
          <div className="mt-3 space-y-3">
            <label className="block">
              <span className="label">Denoise (image to image)</span>
              <input className="field" type="number" min={0.05} max={1} step={0.05} value={denoise} onChange={(event) => setDenoise(Number(event.target.value))} />
            </label>
            <label className="block">
              <span className="label">LoRA file name</span>
              <input className="field" value={loraName} placeholder="optional.safetensors" onChange={(event) => setLoraName(event.target.value)} />
            </label>
            <Slider label="LoRA strength" value={loraStrength} min={0} max={1.5} step={0.05} onChange={setLoraStrength} />
            <label className="block">
              <span className="label">ControlNet file name</span>
              <input className="field" value={controlName} placeholder="optional.safetensors" onChange={(event) => setControlName(event.target.value)} />
            </label>
            <Slider label="ControlNet strength" value={controlStrength} min={0} max={1.5} step={0.05} onChange={setControlStrength} />
            <p className="text-xs text-mute">SDXL only. The files must already be in ComfyUI’s loras and controlnet folders.</p>
          </div>
        </details>
        <button type="button" className="btn btn-primary w-full py-3" disabled={busy || (mode !== "upscale" && !prompt.trim())} onClick={() => void onGenerate()}>
          {busy ? "Sending…" : running ? "Queue another" : "Generate"}
        </button>
        {error && <p className="text-sm text-clay">{error}</p>}
        {showComfyHelp && <ComfyHelp url={health?.comfyui_url || settings?.comfyui_url || "http://127.0.0.1:8188"} flags={settings?.comfy_launch_flags || "--lowvram --fp16-vae"} />}
      </section>
      <section ref={stageRef} className="space-y-4 xl:sticky xl:top-4 xl:self-start">
        <div className="rounded-lg border border-line bg-panel p-4">
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <h2 className="text-lg">{job ? stageLabel(job) : "Ready"}</h2>
            <p className="font-mono text-sm text-mute">{job ? liveElapsed(job.started_at, now, job.duration_ms, job.status) : "—"}</p>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-ink">
            <div className="h-full bg-amber transition-all" style={{ width: `${Math.max(0, Math.min(100, job?.progress ?? 0))}%` }} />
          </div>
          {job?.status === "queued" && job.queue_position > 0 && (
            <p className="mt-2 text-sm text-mute">Waiting. Only one generation uses the GPU at a time. Queue position {job.queue_position}.</p>
          )}
          {job?.status === "failed" && <p className="mt-2 text-sm text-clay">{job.error}</p>}
          {notes.length > 0 && (
            <ul className="mt-3 list-disc space-y-1 pl-4 text-sm text-mute">
              {notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          )}
        </div>
        {images.length > 0 && (
          <ul className="grid gap-3 sm:grid-cols-2">
            {images.map((image) => (
              <li key={image.id} className="overflow-hidden rounded-lg border border-line bg-ink">
                <img src={fileUrl(image.url)} alt={image.prompt} className="w-full object-contain" />
                <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-mute">
                  <span>
                    {modelLabel(image.model)} · seed {image.seed}
                    {image.dry_run ? " · dry-run" : ""}
                  </span>
                  <span className="flex gap-2">
                    <a className="text-amber" href={fileUrl(image.export_png)}>
                      PNG
                    </a>
                    <a className="text-amber" href={fileUrl(image.export_jpg)}>
                      JPG
                    </a>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function stageLabel(job: JobStatus): string {
  if (job.status === "completed") return "Finished";
  if (job.status === "failed") return "Failed";
  if (job.status === "queued") return "Queued";
  return job.stage || "Running";
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block">
      <span className="label flex justify-between">
        <span>{label}</span>
        <span className="font-mono normal-case tracking-normal text-cream">{value}</span>
      </span>
      <input className="w-full" type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

function DropZone({
  dragOver,
  upload,
  onDrag,
  onFile,
  onClear,
}: {
  dragOver: boolean;
  upload: { id: number; url: string; name: string } | null;
  onDrag: (over: boolean) => void;
  onFile: (file: File) => void;
  onClear: () => void;
}) {
  return (
    <div
      className={`rounded-md border border-dashed px-3 py-4 text-sm ${dragOver ? "border-amber bg-amber/10" : "border-line"}`}
      onDragOver={(event) => {
        event.preventDefault();
        onDrag(true);
      }}
      onDragLeave={() => onDrag(false)}
      onDrop={(event) => {
        event.preventDefault();
        onDrag(false);
        const file = event.dataTransfer.files[0];
        if (file) onFile(file);
      }}
    >
      <p className="text-mute">Drop a PNG, JPG, or WebP for image-to-image, upscale, or ControlNet.</p>
      <label className="btn mt-3 cursor-pointer">
        Choose file
        <input
          className="sr-only"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onFile(file);
          }}
        />
      </label>
      {upload && (
        <div className="mt-3 flex items-center gap-3">
          <img src={fileUrl(upload.url)} alt="" className="h-14 w-14 rounded object-cover" />
          <div>
            <p>{upload.name}</p>
            <button type="button" className="text-xs text-amber" onClick={onClear}>
              Remove
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ComfyHelp({ url, flags }: { url: string; flags: string }) {
  return (
    <div className="rounded-md border border-line bg-ink px-3 py-3 text-sm leading-6 text-mute">
      <p className="text-cream">ComfyUI is not connected at {url}.</p>
      <p className="mt-1">
        Images are generated only by ComfyUI on this machine. This app does not call a cloud image API. Install ComfyUI, put the SDXL checkpoint in its models folder, and start it with <span className="font-mono text-cream">{flags}</span>. Then set that local URL in Settings.
      </p>
      <p className="mt-1">Dry-run in Settings draws labeled placeholders for UI work. It is off by default.</p>
    </div>
  );
}
