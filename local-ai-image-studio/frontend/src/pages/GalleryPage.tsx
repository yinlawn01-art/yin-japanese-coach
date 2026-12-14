import { useEffect, useState } from "react";
import { api } from "../api";
import { ImageGrid } from "../components/ImageGrid";
import { MetadataDialog } from "../components/MetadataDialog";
import type { ImageRecord } from "../types";

export function GalleryPage() {
  const [images, setImages] = useState<ImageRecord[]>([]);
  const [open, setOpen] = useState<ImageRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      const body = await api<{ images: ImageRecord[] }>("/history?limit=80");
      setImages(body.images);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the gallery.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <section>
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl">Gallery</h2>
          <p className="text-sm text-mute">Click an image for metadata, PNG or JPG export, or delete.</p>
        </div>
        <button type="button" className="btn" onClick={() => void load()}>
          Refresh
        </button>
      </div>
      {error && <p className="mb-3 text-sm text-clay">{error}</p>}
      <ImageGrid images={images} onOpen={setOpen} empty="No images yet. Generate one, or turn on dry-run if you are only checking the UI." />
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
