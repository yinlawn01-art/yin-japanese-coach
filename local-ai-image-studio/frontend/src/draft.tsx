import { createContext, useContext } from "react";
import type { Draft } from "./types";

export type DraftApi = {
  draft: Draft;
  applyDraft: (prompt: string, negativePrompt: string) => void;
};

export const DraftContext = createContext<DraftApi | null>(null);

export function useDraft(): DraftApi {
  const value = useContext(DraftContext);
  if (!value) {
    throw new Error("Draft context is missing");
  }
  return value;
}
