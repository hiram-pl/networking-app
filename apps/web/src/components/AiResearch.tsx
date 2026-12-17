import { buildResearchPrompt, describeClaudeError } from "@networking-app/core/ai";
import { useState, type FC } from "react";
import { useAi } from "../ai.ts";
import { LongText, useEvolu, type ContactRow } from "../db.ts";
import { SendPreview, useRoute } from "./AiSettings.tsx";
import { Button, Card, inputClass, Muted } from "./ui.tsx";

/** Web research via Claude: sends only public identifiers; you review before saving. */
export const AiResearch: FC<{ contact: ContactRow }> = ({ contact: c }) => {
  const ai = useAi();
  const route = useRoute(ai, "research");
  const { update } = useEvolu();
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const prompt = buildResearchPrompt({
    name: c.name,
    title: c.title ?? null,
    company: c.company ?? null,
    city: c.city ?? null,
    linkedinUrl: c.linkedinUrl ?? null,
    websiteUrl: c.websiteUrl ?? null,
  });

  const run = async () => {
    if (!ai.claude || !route.ok) return;
    setBusy(true);
    setError(null);
    try {
      setDraft(await ai.claude.research(prompt.system, prompt.user));
    } catch (e) {
      setError(describeClaudeError(e));
    } finally {
      setBusy(false);
    }
  };

  const save = (mode: "replace" | "append") => {
    if (!draft?.trim()) return;
    const dated = `AI research, ${new Date().toLocaleDateString()}:\n${draft.trim()}`;
    const text = mode === "append" && c.research ? `${c.research}\n\n${dated}` : dated;
    const v = LongText.fromUnknown(text.slice(0, 20_000));
    if (!v.ok) return setError("Too long to save.");
    update("contact", { id: c.id, research: v.value });
    setDraft(null);
  };

  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Research with AI</h3>
        {draft == null && (
          <Button variant="primary" disabled={!route.ok || busy} onClick={() => void run()}>
            {busy ? "Searching the web…" : "Research"}
          </Button>
        )}
      </div>
      <div className="mt-1">
        <SendPreview route={route} payload={`${prompt.system}\n\n---\n\n${prompt.user}`} />
      </div>
      {busy && <Muted>This can take a minute: Claude searches and reads several sources.</Muted>}
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      {draft != null && (
        <div className="mt-2 space-y-2">
          <Muted>Check it&apos;s the right person, edit, then save it to your research notes.</Muted>
          <textarea className={inputClass} rows={12} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            {c.research ? (
              <>
                <Button variant="primary" onClick={() => save("append")}>Add to research notes</Button>
                <Button onClick={() => save("replace")}>Replace research notes</Button>
              </>
            ) : (
              <Button variant="primary" onClick={() => save("replace")}>Save to research notes</Button>
            )}
            <Button onClick={() => setDraft(null)}>Discard</Button>
          </div>
        </div>
      )}
    </Card>
  );
};
