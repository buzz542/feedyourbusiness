"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { cx } from "@/components/ui/cx";
import { wrapTab } from "@/components/ui/focus-wrap";
import { SearchIcon } from "@/components/ui/icons";
import {
  type Command,
  filterCommands,
  isImeKey,
  isPaletteShortcut,
  movePaletteIndex,
} from "./command-palette-model";
import { FEED_KEYS } from "./feed-keys";

/** The trigger buttons ask the one palette to open with this event. */
const OPEN_EVENT = "fyb:open-palette";

/**
 * Where Cmd or Ctrl+K stays out of the way: a multi-line field (the reply being written) or rich
 * text. A single-line input may open the palette, since the shortcut types nothing there.
 */
const isWritingArea = (el: EventTarget | null) => {
  const node = el as HTMLElement | null;
  return node?.tagName?.toUpperCase() === "TEXTAREA" || !!node?.isContentEditable;
};

/**
 * The command palette (docs/DESIGN-V2.md 5): Cmd+K or Ctrl+K, or the Go to button, opens a native
 * modal dialog. Type to filter, arrows to move, Enter to go, Escape to close; focus goes back where
 * it was. It goes to places in the app and shows the keyboard shortcuts; it never acts on a
 * platform. Like the Reply keys, the shortcut does nothing while typing in a field.
 * Mounted once, in the app frame.
 */
export function CommandPalette() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"commands" | "keys">("commands");
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();

  const results = filterCommands(query);
  const current = results[active];

  useEffect(() => {
    const show = () => {
      if (dialog.current?.open) return;
      returnTo.current = document.activeElement as HTMLElement | null;
      setQuery("");
      setActive(0);
      setMode("commands");
      setOpen(true);
    };
    function onKey(event: KeyboardEvent) {
      if (!isPaletteShortcut(event) || isWritingArea(event.target)) return;
      // Another dialog (a conversation's details) is open: leave it be.
      if (document.querySelector("dialog[open]") && !dialog.current?.open) return;
      event.preventDefault();
      if (dialog.current?.open) dialog.current.close();
      else show();
    }
    document.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, show);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, show);
    };
  }, []);

  // Keep the option the arrows moved to in view: the list scrolls, ten options do not all fit.
  useEffect(() => {
    if (!open || !current) return;
    document.getElementById(`${listId}-${current.id}`)?.scrollIntoView({ block: "nearest" });
  }, [open, current, listId]);

  useEffect(() => {
    const el = dialog.current;
    if (!open || !el) return;
    if (!el.open) el.showModal();
    input.current?.focus();
  }, [open, mode]);

  const choose = (command: Command | undefined) => {
    if (!command) return;
    if (!command.href) {
      setMode("keys");
      return;
    }
    dialog.current?.close();
    router.push(command.href);
  };

  return (
    <dialog
      ref={dialog}
      aria-label={mode === "keys" ? "Keyboard shortcuts" : "Go to"}
      onClose={() => {
        setOpen(false);
        returnTo.current?.focus();
      }}
      onKeyDown={(event) => wrapTab(event, event.currentTarget)}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      className="mx-auto mt-[12vh] w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-control bg-surface p-0 text-ink backdrop:bg-black/60"
    >
      {open && mode === "commands" ? (
        <div className="flex flex-col">
          <div className="flex items-center gap-2 border-b border-rule px-4">
            <SearchIcon className="text-muted" />
            <input
              ref={input}
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={current ? `${listId}-${current.id}` : undefined}
              aria-label="Go to"
              placeholder="Go to a view or page"
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={(event) => {
                if (
                  isImeKey({ isComposing: event.nativeEvent.isComposing, keyCode: event.keyCode })
                )
                  return;
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  setActive((i) =>
                    movePaletteIndex(i, event.key === "ArrowDown" ? "down" : "up", results.length),
                  );
                } else if (event.key === "Enter") {
                  event.preventDefault();
                  choose(current);
                }
              }}
              className="min-h-14 w-full bg-transparent text-base outline-none placeholder:text-muted"
              // The open palette is the focus cue; the global focus ring (unlayered) would box the field.
              style={{ outline: "none" }}
            />
          </div>
          <ul
            id={listId}
            role="listbox"
            aria-label="Places"
            className="max-h-80 overflow-y-auto p-2"
          >
            {results.map((command, i) => (
              <li
                key={command.id}
                id={`${listId}-${command.id}`}
                role="option"
                aria-selected={i === active}
                data-palette-option=""
                onPointerMove={() => setActive(i)}
                onClick={() => choose(command)}
                className={cx(
                  "flex min-h-11 cursor-pointer items-center justify-between gap-4 rounded-xl px-3 text-sm",
                  i === active ? "bg-selected" : null,
                )}
              >
                <span>{command.label}</span>
                <span className="text-xs text-muted">{command.group}</span>
              </li>
            ))}
            {results.length === 0 ? (
              <li role="presentation" className="px-3 py-4 text-sm text-muted">
                Nothing matches. Try a view name, Settings or Product.
              </li>
            ) : null}
          </ul>
          <p className="border-t border-rule px-4 py-2.5 text-xs text-muted">
            Arrow keys to move, Enter to go, Esc to close.
          </p>
        </div>
      ) : null}
      {open && mode === "keys" ? (
        <div className="p-5">
          <h2 className="mb-1 text-lg font-semibold tracking-tight">Keyboard shortcuts</h2>
          <p className="mb-4 text-sm text-muted">
            On the Reply list. They do nothing while you type in a field.
          </p>
          <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-2 text-sm">
            {[
              ["Ctrl K", "Open this palette (Cmd K on a Mac)"] as const,
              ...FEED_KEYS.map(([k, , l]) => [k, l] as const),
            ].map(([key, label]) => (
              <div key={key} className="contents">
                <dt>
                  <kbd className="inline-block min-w-6 rounded-md border border-control bg-paper px-1.5 text-center font-mono text-xs leading-5">
                    {key}
                  </kbd>
                </dt>
                <dd>{label}</dd>
              </div>
            ))}
          </dl>
          <button
            ref={(el) => {
              // Focus lands on the way back, so Enter or Escape both work at once.
              if (el && mode === "keys") el.focus();
            }}
            type="button"
            onClick={() => setMode("commands")}
            className="mt-5 inline-flex min-h-11 items-center rounded-full border border-control px-4 text-sm font-medium hover:border-ink sm:min-h-9"
          >
            Back
          </button>
        </div>
      ) : null}
    </dialog>
  );
}

const noSubscribe = () => () => undefined;

/** A visible way in for mouse and touch: opens the palette. */
export function PaletteTrigger({ className }: { className?: string }) {
  const mac = useSyncExternalStore(
    noSubscribe,
    () => /Mac|iPhone|iPad/.test(navigator.platform),
    () => false,
  );
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-keyshortcuts={mac ? "Meta+K" : "Control+K"}
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
      className={cx(
        "inline-flex min-h-11 items-center gap-2 rounded-xl border border-control px-3 text-sm whitespace-nowrap text-muted hover:border-ink hover:text-ink sm:min-h-9",
        className,
      )}
    >
      <SearchIcon />
      Go to
      <kbd
        aria-hidden="true"
        className="ml-auto hidden rounded-md border border-rule px-1 font-mono text-xs sm:inline"
      >
        {mac ? "Cmd K" : "Ctrl K"}
      </kbd>
    </button>
  );
}
