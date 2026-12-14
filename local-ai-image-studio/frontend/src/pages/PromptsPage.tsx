import { useEffect, useState } from "react";
import { api, apiJson } from "../api";
import { useDraft } from "../draft";
import type { Favorite, Template } from "../types";

export function PromptsPage() {
  const { applyDraft } = useDraft();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [negative, setNegative] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      const [templateBody, favoriteBody] = await Promise.all([
        api<{ templates: Template[] }>("/templates"),
        api<{ favorites: Favorite[] }>("/favorites"),
      ]);
      setTemplates(templateBody.templates);
      setFavorites(favoriteBody.favorites);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load prompts.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function usePrompt(nextPrompt: string, nextNegative: string) {
    applyDraft(nextPrompt, nextNegative);
    window.location.hash = "#/";
  }

  async function addTemplate() {
    try {
      await apiJson("/templates", "POST", { name, prompt, negative_prompt: negative });
      setName("");
      setPrompt("");
      setNegative("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the template.");
    }
  }

  return (
    <section className="grid gap-8 lg:grid-cols-2">
      <div>
        <h2 className="text-2xl">Templates</h2>
        <p className="mb-4 text-sm text-mute">Starting points. Applying one opens Generate with the text filled in.</p>
        {error && <p className="mb-3 text-sm text-clay">{error}</p>}
        <ul className="space-y-3">
          {templates.map((item) => (
            <li key={item.id} className="rounded-md border border-line bg-panel p-3">
              <div className="mb-1 flex items-start justify-between gap-3">
                <h3>{item.name}</h3>
                <div className="flex gap-2">
                  <button type="button" className="btn" onClick={() => usePrompt(item.prompt, item.negative_prompt)}>
                    Use
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() =>
                      void api(`/templates/${item.id}`, { method: "DELETE" })
                        .then(load)
                        .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not delete the template."))
                    }
                  >
                    Delete
                  </button>
                </div>
              </div>
              <p className="text-sm text-mute">{item.prompt}</p>
            </li>
          ))}
        </ul>
        <form
          className="mt-4 space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            void addTemplate();
          }}
        >
          <input className="field" placeholder="Template name" value={name} onChange={(event) => setName(event.target.value)} required />
          <textarea className="field min-h-20" placeholder="Prompt" value={prompt} onChange={(event) => setPrompt(event.target.value)} required />
          <textarea className="field min-h-16" placeholder="Negative prompt" value={negative} onChange={(event) => setNegative(event.target.value)} />
          <button className="btn btn-primary" type="submit">
            Save template
          </button>
        </form>
      </div>
      <div>
        <h2 className="text-2xl">Favorites</h2>
        <p className="mb-4 text-sm text-mute">Saved from an image’s metadata, or kept here after you like a result.</p>
        <ul className="space-y-3">
          {favorites.length === 0 && <li className="text-sm text-mute">No favorites yet.</li>}
          {favorites.map((item) => (
            <li key={item.id} className="rounded-md border border-line bg-panel p-3">
              <div className="mb-1 flex items-start justify-between gap-3">
                <h3>{item.title}</h3>
                <div className="flex gap-2">
                  <button type="button" className="btn" onClick={() => usePrompt(item.prompt, item.negative_prompt)}>
                    Use
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() =>
                      void api(`/favorites/${item.id}`, { method: "DELETE" })
                        .then(load)
                        .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not delete the favorite."))
                    }
                  >
                    Delete
                  </button>
                </div>
              </div>
              <p className="text-sm text-mute">{item.prompt}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
