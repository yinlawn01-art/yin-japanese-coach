import type { GenerateResult, Settings } from "./types";

export const API_BASE = window.studio?.apiBase || import.meta.env.VITE_API_BASE || "http://127.0.0.1:8765";

export class ApiError extends Error {
  code: string;
  status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function fileUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, init);
  } catch {
    throw new ApiError(
      "Cannot reach the local API at " + API_BASE + ". Start the backend, then reload.",
      "api_offline",
      0,
    );
  }
  if (!response.ok) {
    let message = response.statusText || "Request failed";
    let code = "http_error";
    try {
      const body = (await response.json()) as { detail?: { message?: string; code?: string } | string };
      if (typeof body.detail === "string") {
        message = body.detail;
      } else if (body.detail) {
        message = body.detail.message || message;
        code = body.detail.code || code;
      }
    } catch {
      /* The body was not JSON. */
    }
    throw new ApiError(message, code, response.status);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export function apiJson<T>(path: string, method: string, body: unknown): Promise<T> {
  return api<T>(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function uploadImage(file: File): Promise<{ id: number; url: string; original_name: string }> {
  const data = new FormData();
  data.append("file", file);
  return api( "/uploads", { method: "POST", body: data });
}

export function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  return apiJson<Settings>("/settings", "PUT", patch);
}

export function generate(body: Record<string, unknown>): Promise<GenerateResult> {
  return apiJson<GenerateResult>("/generate", "POST", body);
}
