import { useEffect, useState } from "react";
import { api } from "./api";
import { Layout } from "./components/Layout";
import { DraftContext } from "./draft";
import { GalleryPage } from "./pages/GalleryPage";
import { GeneratePage } from "./pages/GeneratePage";
import { HistoryPage } from "./pages/HistoryPage";
import { PromptsPage } from "./pages/PromptsPage";
import { SettingsPage } from "./pages/SettingsPage";
import type { Draft, GpuReport, Health, Settings, UpdateInfo } from "./types";

function readRoute(): string {
  const hash = window.location.hash.replace(/^#/, "") || "/";
  if (hash.startsWith("/gallery")) return "/gallery";
  if (hash.startsWith("/history")) return "/history";
  if (hash.startsWith("/prompts")) return "/prompts";
  if (hash.startsWith("/settings")) return "/settings";
  return "/";
}

export function App() {
  const [route, setRoute] = useState(readRoute);
  const [health, setHealth] = useState<Health | null>(null);
  const [gpu, setGpu] = useState<GpuReport | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [offline, setOffline] = useState(false);
  const [draft, setDraft] = useState<Draft>({ prompt: "", negative_prompt: "", nonce: 0 });

  useEffect(() => {
    const onHash = () => setRoute(readRoute());
    window.addEventListener("hashchange", onHash);
    if (!window.location.hash) window.location.hash = "#/";
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    let stop = false;
    async function loadSettings() {
      try {
        const nextSettings = await api<Settings>("/settings");
        if (!stop) setSettings(nextSettings);
      } catch {
        if (!stop) setOffline(true);
      }
    }
    async function tick() {
      try {
        const [nextHealth, nextGpu] = await Promise.all([api<Health>("/health"), api<GpuReport>("/gpu")]);
        if (stop) return;
        setHealth(nextHealth);
        setGpu(nextGpu);
        setOffline(false);
      } catch {
        if (!stop) setOffline(true);
      }
    }
    void loadSettings();
    void tick();
    const timer = window.setInterval(() => void tick(), 5000);
    void api<UpdateInfo>("/updates")
      .then((info) => {
        if (!stop) setUpdate(info);
      })
      .catch(() => {
        if (!stop) {
          setUpdate({
            checked: false,
            update_available: false,
            current: "",
            latest: null,
            offline: true,
            message: "Update check skipped.",
          });
        }
      });
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, []);

  let page = <GeneratePage health={health} settings={settings} />;
  if (route === "/gallery") page = <GalleryPage />;
  if (route === "/history") page = <HistoryPage />;
  if (route === "/prompts") page = <PromptsPage />;
  if (route === "/settings") {
    page = <SettingsPage gpu={gpu} onSaved={setSettings} />;
  }

  return (
    <DraftContext.Provider
      value={{
        draft,
        applyDraft: (prompt, negativePrompt) => setDraft({ prompt, negative_prompt: negativePrompt, nonce: Date.now() }),
      }}
    >
      <Layout
        route={route}
        health={health}
        gpu={gpu}
        dryRun={settings?.dry_run ?? health?.dry_run ?? false}
        lowVram={settings?.low_vram ?? health?.low_vram ?? true}
        offline={offline}
        update={update}
      >
        {page}
      </Layout>
    </DraftContext.Provider>
  );
}
