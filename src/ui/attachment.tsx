import { useId, useRef, useState, type ChangeEvent } from "react";
import { attachmentIcons } from "./assets";
import "./attachment.css";
import { formats, type SupportedType, validateFile } from "../domain/attachment";

function formatSize(bytes: number) {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${Number((bytes / 1000).toFixed(2))} KB`;
  return `${Number((bytes / 1_000_000).toFixed(2))} MB`;
}

type AttachmentFieldProps = {
  accent: keyof typeof attachmentIcons;
  label?: string;
  privacyHintId?: string;
  onChecking?: (checking: boolean) => void;
  onChange?: (file: File | null) => void;
};

export function AttachmentField({
  accent,
  label = "Attach Supporting Document",
  onChange,
  onChecking,
  privacyHintId,
}: AttachmentFieldProps) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const latestSelection = useRef(0);
  const picker = useRef<HTMLInputElement>(null);
  const id = useId();

  async function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const candidate = event.currentTarget.files?.[0];
    if (!candidate) return;
    event.currentTarget.value = "";
    const selection = ++latestSelection.current;
    onChecking?.(true);
    let problem: string;
    try {
      problem = await validateFile(candidate);
    } catch {
      problem = "Unable to attach this file.";
    }
    if (selection !== latestSelection.current) return;
    onChecking?.(false);
    setError(problem);
    if (!problem) {
      setFile(candidate);
      onChange?.(candidate);
    }
  }

  function removeFile() {
    latestSelection.current++;
    onChecking?.(false);
    setFile(null);
    setError("");
    onChange?.(null);
    picker.current?.focus();
  }

  return (
    <div className="attachment-field">
      <div className="attachment-field__controls">
        <label className="attachment-picker">
          <span className="attachment-icon attachment-icon--clip" aria-hidden="true" />
          {label}
          <input ref={picker} type="file" accept={Object.keys(formats).join(",")}
            aria-invalid={error ? true : undefined}
            aria-describedby={`${id}-formats ${privacyHintId ?? id + "-privacy"}${error ? ` ${id}-error` : ""}`}
            onChange={selectFile} />
        </label>
        <span id={`${id}-formats`} className="attachment-formats">PNG · JPEG · WebP · PDF · Maximum 5 MB · Optional</span>
      </div>
      {error && <div className="attachment-error">
        <span className="attachment-icon attachment-icon--error" aria-hidden="true" />
        <p id={`${id}-error`} role="alert">{error}</p>
        <button type="button" aria-label="Dismiss attachment error" onClick={() => {
          setError("");
          picker.current?.focus();
        }}><span className="attachment-icon attachment-icon--remove" aria-hidden="true" /></button>
      </div>}
      {file && (
        <div className="attachment-file">
          <span className="attachment-file__art"><img src={attachmentIcons[accent].src} alt="" width="63" height="60" /></span>
          <span className="attachment-file__details" role="status">
            <strong>{file.name}</strong>
            <span>{formats[file.type as SupportedType]} · {formatSize(file.size)}</span>
          </span>
          <button type="button" className="attachment-file__remove" aria-label="Remove attachment" onClick={removeFile}>
            <span className="attachment-icon attachment-icon--remove" aria-hidden="true" />
          </button>
        </div>
      )}
      {!privacyHintId && <p id={`${id}-privacy`} className="attachment-notice">
        <span className="attachment-icon attachment-icon--info" aria-hidden="true" />
        Please avoid sharing personal or confidential documents.
      </p>}
    </div>
  );
}
