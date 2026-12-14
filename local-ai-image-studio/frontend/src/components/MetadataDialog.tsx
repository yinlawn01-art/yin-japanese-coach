import { useState } from "react";
import { api, apiJson, fileUrl } from "../api";
import { formatDuration, formatWhen, modelLabel } from "../format";
import type { ImageRecord } from "../types";

type Props = {
  image: ImageRecord;
  onClose: () => void;
  onDeleted: (id: number) => void;
};

export function MetadataDialog({ image, onClose, onDeleted }: Props) {
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const rows: Array<[string, string]> = [
    ["Model", modelLabel(image.model)],
    ["Mode", image.mode],
    ["Size", `${image.width}×${image.height}`],
    ["Steps", String(image.steps)],
    ["CFG", String(image.cfg)],
    ["Seed", String(image.seed)],
    ["Time", formatDuration(image.duration_ms)],
    ["Created", formatWhen(image.created_at)],
    ["Dry-run", image.dry_run ? "Yes — placeholder, not a model image" : "No"],
    ["Workflow", String(image.metadata.workflow ?? "—")],
    ["LoRA", String(image.metadata.lora_name ?? "—")],
    ["ControlNet", String(image.metadata.controlnet_name ?? "—")],
  ];

  async function favorite() {
    setBusy(true);
    setNote(null);
    try {
      await apiJson("/favorites", "POST", {
        title: image.prompt.slice(0, 48) || "Favorite",
        prompt: image.prompt,
        negative_prompt: image.negative_prompt,
      });
      setNote("Saved to favorite prompts.");
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Could not save the favorite.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm("Delete this image from the gallery and from disk?")) return;
    setBusy(true);
    try {
      await api(`/image/${image.id}`, { method: "DELETE" });
      onDeleted(image.id);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Could not delete the image.");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/60 p-4 md:items-center" onClick={onClose}>
      <div
        className="grid max-h-[90vh] w-full max-w-4xl grid-cols-1 overflow-auto rounded-lg border border-line bg-panel md:grid-cols-[minmax(0,1fr)_320px]"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-label="Image metadata"
      >
        <div className="flex items-center justify-center bg-ink p-4">
          <img src={fileUrl(image.url)} alt={image.prompt || "Generated image"} className="max-h-[70vh] max-w-full object-contain" />
        </div>
        <div className="flex flex-col gap-3 p-4">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-lg">Metadata</h2>
            <button type="button" className="btn" onClick={onClose}>
              Close
            </button>
          </div>
          {image.dry_run && <p className="text-sm text-clay">Dry-run placeholder. No model ran.</p>}
          <p className="text-sm leading-6 text-cream">{image.prompt || "No prompt"}</p>
          {image.negative_prompt && <p className="text-sm text-mute">Negative: {image.negative_prompt}</p>}
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            {rows.map(([key, value]) => (
              <div key={key} className="contents">
                <dt className="text-mute">{key}</dt>
                <dd className="font-mono text-xs leading-5">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-auto flex flex-wrap gap-2">
            <a className="btn" href={fileUrl(image.export_png)}>
              PNG
            </a>
            <a className="btn" href={fileUrl(image.export_jpg)}>
              JPG
            </a>
            <button type="button" className="btn" disabled={busy} onClick={() => void favorite()}>
              Favorite prompt
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => void navigator.clipboard.writeText(String(image.seed))}>
              Copy seed
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => void remove()}>
              Delete
            </button>
          </div>
          {note && <p className="text-sm text-mute">{note}</p>}
        </div>
      </div>
    </div>
  );
}
