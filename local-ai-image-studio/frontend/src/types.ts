export type ModelId = "sdxl" | "flux_schnell";
export type Mode = "text2img" | "img2img" | "upscale";

export type Settings = {
  comfyui_url: string;
  dry_run: boolean;
  low_vram: boolean;
  allow_resolution_override: boolean;
  checkpoint_sdxl: string;
  checkpoint_flux: string;
  clip_l: string;
  t5: string;
  flux_vae: string;
  upscale_model: string;
  update_check_url: string;
  github_repo: string;
  comfy_launch_flags: string;
};

export type GpuReport = {
  available: boolean;
  name: string | null;
  vram_total_mb: number | null;
  vram_used_mb: number | null;
  vram_free_mb: number | null;
  driver: string | null;
  source: string;
  low_vram_mode: boolean;
  profile: string;
  error: string | null;
};

export type Health = {
  status: string;
  version: string;
  comfyui: boolean;
  comfyui_url: string;
  dry_run: boolean;
  low_vram: boolean;
};

export type UpdateInfo = {
  checked: boolean;
  update_available: boolean;
  current: string;
  latest: string | null;
  offline?: boolean;
  message: string | null;
};

export type ImageRecord = {
  id: number;
  job_id: string;
  prompt: string;
  negative_prompt: string;
  model: string;
  width: number;
  height: number;
  steps: number;
  cfg: number;
  seed: number;
  mode: string;
  dry_run: boolean;
  format: string;
  created_at: string;
  duration_ms: number | null;
  metadata: Record<string, unknown>;
  url: string;
  export_png: string;
  export_jpg: string;
};

export type JobStatus = {
  job_id: string;
  status: string;
  progress: number;
  stage: string | null;
  error: string | null;
  error_code: string | null;
  queue_position: number;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  duration_ms: number | null;
  params: {
    request?: Record<string, unknown>;
    notes?: string[];
  };
  images: ImageRecord[];
};

export type Adjustment = {
  width: number;
  height: number;
  batch: number;
  steps: number;
  cfg: number;
  notes: string[];
};

export type GenerateResult = {
  job_id: string;
  status: string;
  adjusted: Adjustment;
};

export type Template = {
  id: number;
  name: string;
  prompt: string;
  negative_prompt: string;
  created_at: string;
};

export type Favorite = {
  id: number;
  title: string;
  prompt: string;
  negative_prompt: string;
  created_at: string;
};

export type Upload = {
  id: number;
  filename: string;
  original_name: string;
  url: string;
};

export type Draft = {
  prompt: string;
  negative_prompt: string;
  nonce: number;
};
