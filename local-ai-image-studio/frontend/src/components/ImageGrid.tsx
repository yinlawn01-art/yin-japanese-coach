import { fileUrl } from "../api";
import { modelLabel } from "../format";
import type { ImageRecord } from "../types";

type Props = {
  images: ImageRecord[];
  onOpen: (image: ImageRecord) => void;
  empty: string;
};

export function ImageGrid({ images, onOpen, empty }: Props) {
  if (images.length === 0) {
    return <p className="rounded-md border border-dashed border-line px-4 py-10 text-center text-sm text-mute">{empty}</p>;
  }
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-4">
      {images.map((image) => (
        <li key={image.id}>
          <button
            type="button"
            onClick={() => onOpen(image)}
            className="group w-full overflow-hidden rounded-md border border-line bg-panel text-left"
          >
            <img src={fileUrl(image.url)} alt="" className="aspect-square w-full object-cover" />
            <span className="block px-2 py-2">
              <span className="line-clamp-2 text-xs text-cream">{image.prompt || image.mode}</span>
              <span className="mt-1 block font-mono text-[11px] text-mute">
                {modelLabel(image.model)} · {image.width}×{image.height}
                {image.dry_run ? " · dry-run" : ""}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
