import { useEffect, useState } from "react";

type Preview =
  | { kind: "idle" }
  | { kind: "loading"; url: string }
  | { kind: "ok"; url: string }
  | { kind: "error" };

/** Returns the normalized URL, or null if it isn't a usable http(s) address. */
function parseImageUrl(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.href
      : null;
  } catch {
    return null;
  }
}

interface ImageModalProps {
  initialUrl: string;
  autoFilled: boolean;
  /** Called with the chosen URL, or "" to clear the image. */
  onSave: (url: string) => void;
  onClose: () => void;
}

/** Child dialog of the popup: edit the image URL, check it with Preview, then apply it. */
export function ImageModal({
  initialUrl,
  autoFilled,
  onSave,
  onClose,
}: ImageModalProps) {
  const [draft, setDraft] = useState(initialUrl);
  const [preview, setPreview] = useState<Preview>(() => {
    const url = parseImageUrl(initialUrl);
    return url ? { kind: "loading", url } : { kind: "idle" };
  });

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const parsed = parseImageUrl(draft);
  const draftInvalid = draft.trim() !== "" && parsed === null;

  function runPreview() {
    if (!parsed) {
      setPreview({ kind: "error" });
      return;
    }
    setPreview({ kind: "loading", url: parsed });
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="image-modal-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 id="image-modal-title">Product image</h2>

        <div className="field">
          <label htmlFor="image-url">
            Image URL
            {autoFilled && <span className="auto">auto-filled</span>}
          </label>
          <input
            id="image-url"
            type="url"
            placeholder="https://…"
            value={draft}
            autoFocus
            aria-invalid={draftInvalid}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                runPreview();
              }
            }}
          />
        </div>

        <div className="preview" aria-live="polite">
          {preview.kind === "idle" && (
            <span>Click Preview to check the image</span>
          )}
          {preview.kind === "error" && (
            <span className="preview-error">
              {parsed ? "Couldn't load that image." : "Enter a valid http(s) URL."}
            </span>
          )}
          {preview.kind === "loading" && <span>Loading…</span>}
          {(preview.kind === "loading" || preview.kind === "ok") && (
            <img
              key={preview.url}
              src={preview.url}
              alt="Product preview"
              hidden={preview.kind === "loading"}
              onLoad={() => setPreview({ kind: "ok", url: preview.url })}
              onError={() => setPreview({ kind: "error" })}
            />
          )}
        </div>

        <div className="modal-actions">
          <button
            type="button"
            className="btn secondary"
            onClick={() => onSave("")}
            disabled={initialUrl === "" && draft === ""}
          >
            Clear
          </button>
          <button
            type="button"
            className="btn secondary"
            onClick={runPreview}
            disabled={draft.trim() === ""}
          >
            Preview
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => parsed && onSave(parsed)}
            disabled={!parsed}
          >
            Use image
          </button>
        </div>
        <button type="button" className="link-btn" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}
