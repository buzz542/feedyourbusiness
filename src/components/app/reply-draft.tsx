"use client";

import { useId, useState, useTransition } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { DRAFTABLE_SOURCES } from "@/server/drafts/rules";

/**
 * The suggested reply on a Reply card (the founder, 6 Dec 2026). The user asks for a suggestion,
 * changes it into their own words, copies it, opens the conversation and pastes it there
 * themselves. FeedYourBusiness never posts. Hacker News shows "Write this one yourself": its
 * guidelines ban AI-written or AI-edited comments.
 */

export type SuggestOutcome =
  | { kind: "drafted"; id: string; text: string; similar: boolean }
  | { kind: "write_yourself" }
  | { kind: "cap"; cap: number }
  | { kind: "error"; message: string };

export type SuggestReply = (productPostId: string) => Promise<SuggestOutcome>;
export type MarkReplySent = (input: { draftId: string; finalText: string }) => Promise<{
  ok: boolean;
}>;

export interface ExistingDraft {
  id: string;
  text: string;
  finalText: string | null;
  status: "drafted" | "sent";
}

const DRAFTABLE = new Set<string>(DRAFTABLE_SOURCES);
export const OWN_WORDS = "Change it so it sounds like you. You post it yourself.";
export const HN_NOTE =
  "Write this one yourself. Hacker News asks for comments written by people, so we never suggest one here.";

const OPEN_LABEL: Record<string, string> = {
  reddit: "Open on Reddit",
  x: "Open on X",
  bluesky: "Open on Bluesky",
};

/**
 * The community's rules page, built from the thread's own link and opened by the user in their own
 * browser (we never fetch Reddit ourselves). Many communities ban self-promotion or links, and a
 * suggestion cannot know that, so the reader checks before posting.
 */
export function rulesLink(source: string, url: string): { href: string; name: string } | null {
  if (source !== "reddit") return null;
  const m = /^(https?:\/\/[^/]+\/r\/([A-Za-z0-9_]+))\//.exec(url);
  return m ? { href: `${m[1]}/about/rules`, name: `r/${m[2]}` } : null;
}

export function ReplyDraft({
  productPostId,
  source,
  url,
  existing = null,
  suggest,
  markSent,
}: {
  productPostId: string;
  source: string;
  url: string;
  existing?: ExistingDraft | null;
  suggest?: SuggestReply;
  markSent?: MarkReplySent;
}) {
  const [draft, setDraft] = useState<ExistingDraft | null>(existing);
  const [text, setText] = useState(existing?.finalText ?? existing?.text ?? "");
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const fieldId = useId();
  const rules = rulesLink(source, url);

  if (source === "hackernews")
    return (
      <p data-card-draft="write-yourself" className="text-sm text-muted">
        {HN_NOTE}
      </p>
    );
  if (!DRAFTABLE.has(source) || !suggest) return null;

  const ask = () =>
    start(async () => {
      // A new suggestion replaces the text box, so ask before throwing away the user's edits.
      if (
        draft &&
        text.trim() !== draft.text.trim() &&
        !window.confirm("Replace your edits with a new suggestion?")
      )
        return;
      setNotice(null);
      const result = await suggest(productPostId).catch((): SuggestOutcome => ({
        kind: "error",
        message: "Could not suggest a reply. Try again.",
      }));
      if (result.kind === "drafted") {
        setDraft({ id: result.id, text: result.text, finalText: null, status: "drafted" });
        setText(result.text);
        if (result.similar)
          setNotice(
            "This reads a lot like one of your recent replies. Change the wording before you post it.",
          );
      } else if (result.kind === "write_yourself") setNotice(HN_NOTE);
      else if (result.kind === "cap")
        setNotice(
          `You have reached today's ${result.cap} suggestions for this platform. Write this one yourself or come back tomorrow.`,
        );
      else setNotice(result.message);
    });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setNotice("Copy failed. Select the text and copy it yourself.");
    }
  };

  const sent = () =>
    start(async () => {
      if (!draft || !markSent) return;
      const finalText = text.trim();
      if (!finalText) return setNotice("Write the reply you posted first.");
      const result = await markSent({ draftId: draft.id, finalText }).catch(() => ({ ok: false }));
      if (result.ok) setDraft({ ...draft, finalText, status: "sent" });
      else setNotice("Could not mark it sent. Try again.");
    });

  if (!draft)
    return (
      <div data-card-draft="none" className="flex flex-col gap-2 text-sm">
        <div>
          <Button variant="secondary" onClick={ask} disabled={pending}>
            {pending ? "Suggesting..." : "Suggest a reply"}
          </Button>
        </div>
        {notice ? (
          <p role="status" className="text-muted">
            {notice}
          </p>
        ) : null}
      </div>
    );

  if (draft.status === "sent")
    return (
      <div data-card-draft="sent" className="flex flex-col gap-1 text-sm">
        <p className="font-medium text-ink">You posted this:</p>
        <p className="whitespace-pre-wrap text-muted">{draft.finalText}</p>
      </div>
    );

  return (
    <div data-card-draft="drafted" className="flex flex-col gap-2 text-sm">
      <label htmlFor={fieldId} className="font-medium text-ink">
        Suggested reply
      </label>
      <p className="text-muted">{OWN_WORDS}</p>
      <textarea
        id={fieldId}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={Math.min(10, Math.max(4, text.split("\n").length + 2))}
        maxLength={2000}
        className="w-full rounded-xl border border-control bg-surface p-3 text-[15px] leading-relaxed text-ink"
      />
      {notice ? (
        <p role="status" className="text-muted">
          {notice}
        </p>
      ) : null}
      {rules ? (
        <p className="text-muted">
          <a
            href={rules.href}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-4"
          >
            Check {rules.name}&apos;s rules before you post
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          . Some communities ban self-promotion or links.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={copy} data-action="copy">
          {copied ? "Copied" : "Copy"}
        </Button>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClass("secondary")}
        >
          {OPEN_LABEL[source] ?? "Open conversation"}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        {markSent ? (
          <Button variant="secondary" onClick={sent} disabled={pending}>
            I posted it
          </Button>
        ) : null}
        <Button variant="quiet" onClick={ask} disabled={pending}>
          {pending ? "Writing..." : "Write another"}
        </Button>
      </div>
    </div>
  );
}
