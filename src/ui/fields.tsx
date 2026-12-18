import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { ScrollFade } from "./layers";
import "./fields.css";

type FieldProps = {
  label: string;
  disabled?: boolean;
  error?: string | undefined;
  required?: boolean;
};

type TextFieldProps = FieldProps & {
  value: string;
  inputMode?: "text" | "email";
  onChange: (value: string) => void;
  placeholder?: string;
};

export function TextField({ label, value, onChange, placeholder, disabled, error, required, inputMode }: TextFieldProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const animationFrame = useRef<number>(0);
  const [rightOverflow, setRightOverflow] = useState(false);

  function measureOverflow() {
    const element = input.current;
    if (element) {
      setRightOverflow(element.scrollWidth - element.clientWidth - element.scrollLeft > 1);
    }
  }

  function measureAfterInteraction() {
    cancelAnimationFrame(animationFrame.current);
    animationFrame.current = requestAnimationFrame(measureOverflow);
  }

  useLayoutEffect(measureOverflow, [value]);

  useLayoutEffect(() => {
    const element = input.current;
    if (!element) return;
    const observer = new ResizeObserver(measureAfterInteraction);
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(animationFrame.current);
    };
  }, []);

  return (
    <div className="ds-field">
      <label className="ds-field-label" htmlFor={id}>{label}</label>
      <div className="ds-text-field" data-right-overflow={rightOverflow} data-disabled={disabled}>
        <input
          ref={input}
          className="ds-field-control ds-text-input"
          id={id}
          type="text"
          inputMode={inputMode}
          required={required}
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => onChange(event.currentTarget.value)}
          onFocus={measureAfterInteraction}
          onBlur={measureAfterInteraction}
          onScroll={measureOverflow}
          onSelect={measureAfterInteraction}
        />
      </div>
      {error && <span className="ds-field-error" id={`${id}-error`}>{error}</span>}
    </div>
  );
}

type DropdownOption = {
  value: string;
  label: string;
  aliases?: readonly string[];
};

function DropdownLabel({ text }: { text: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const content = useRef<HTMLSpanElement>(null);
  const [clipped, setClipped] = useState(false);

  useLayoutEffect(() => {
    const wrapper = box.current;
    const label = content.current;
    if (!wrapper || !label) return;
    const measure = () => setClipped(label.offsetWidth > wrapper.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(wrapper);
    observer.observe(label);
    return () => observer.disconnect();
  }, [text]);

  return (
    <span ref={box} className="ds-dropdown-label" data-clipped={clipped} title={clipped ? text : undefined}>
      <span ref={content}>{text}</span>
    </span>
  );
}

type DropdownProps = FieldProps & {
  options: readonly DropdownOption[];
  value?: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  searchable?: boolean;
  request?: { label: string; onClick: () => void };
};

export function Dropdown({
  label,
  options,
  value,
  onChange,
  placeholder,
  searchPlaceholder = "Search options",
  searchable = options.length > 10,
  request,
  disabled,
  error,
}: DropdownProps) {
  const id = useId();
  const fieldRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const optionsRef = useRef<HTMLDivElement>(null);
  const focusLastOnOpen = useRef(false);
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const [focusedValue, setFocusedValue] = useState<string>();

  const isOpen = expanded && !disabled;
  const selected = options.find((option) => option.value === value);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const matches = options.filter((option) =>
    [option.label, ...option.aliases ?? []].some((term) =>
      term.toLocaleLowerCase().includes(normalizedQuery),
    ),
  );
  const tabbableOption = matches.find((option) => option.value === focusedValue)
    ?? matches.find((option) => option.value === value)
    ?? matches[0];

  function focusOption(index: number) {
    const items = optionsRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]');
    items?.[index]?.focus();
  }

  function open(focusLast = false) {
    focusLastOnOpen.current = focusLast;
    setExpanded(true);
  }

  function dismiss(restoreFocus = false) {
    setExpanded(false);
    setQuery("");
    setFocusedValue(undefined);
    if (restoreFocus) triggerRef.current?.focus();
  }

  useLayoutEffect(() => {
    if (disabled && expanded) dismiss();
  }, [disabled, expanded]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const field = fieldRef.current;
    const trigger = triggerRef.current;
    const panel = panelRef.current;
    if (!field || !trigger || !panel) return;

    function position() {
      if (!trigger || !panel) return;
      const rect = trigger.getBoundingClientRect();
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop ?? 0;
      const bottom = top + (viewport?.height ?? window.innerHeight);
      const below = bottom - rect.bottom;
      const above = rect.top - top;
      const opensAbove = below < panel.scrollHeight && above > below;
      panel.dataset.placement = opensAbove ? "above" : "below";
      panel.style.setProperty("--dropdown-available", `${Math.max(0, (opensAbove ? above : below) - 12)}px`);
    }

    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !field?.contains(event.target)) {
        const hadFocus = field?.contains(document.activeElement);
        dismiss();
        if (hadFocus) {
          requestAnimationFrame(() => {
            if (document.activeElement === document.body) trigger?.focus({ preventScroll: true });
          });
        }
      }
    }

    function reposition(event: Event) {
      if (event.target instanceof Node && panel?.contains(event.target)) return;
      position();
    }

    position();
    const items = optionsRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]');
    const current = optionsRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    const option = focusLastOnOpen.current ? items?.[items.length - 1] : current ?? items?.[0];
    const initial = searchRef.current ?? option ?? panel.querySelector("button") ?? panel;
    initial.focus();

    document.addEventListener("pointerdown", outside);
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", position);
    window.visualViewport?.addEventListener("resize", position);
    window.visualViewport?.addEventListener("scroll", position);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", position);
      window.visualViewport?.removeEventListener("resize", position);
      window.visualViewport?.removeEventListener("scroll", position);
    };
  }, [isOpen, searchable]);

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing) return;

    if (isOpen && event.key === "Escape") {
      event.stopPropagation();
      event.preventDefault();
      dismiss(true);
      return;
    }

    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

    const arrow = event.key === "ArrowDown" || event.key === "ArrowUp";
    const up = event.key === "ArrowUp";
    const last = matches.length - 1;
    if (event.target === triggerRef.current && arrow) {
      event.preventDefault();
      if (!isOpen) open(up);
      else if (!up && searchable) searchRef.current?.focus();
      else focusOption(up ? last : 0);
      return;
    }

    if (!isOpen || matches.length === 0) return;
    if (event.target === searchRef.current && arrow) {
      event.preventDefault();
      focusOption(up ? last : 0);
      return;
    }

    const index = Array.from(optionsRef.current?.children ?? []).indexOf(event.target as Element);
    if (index < 0) return;

    const target =
      event.key === "Home" ? 0 :
      event.key === "End" ? last :
      event.key === "ArrowDown" ? Math.min(last, index + 1) :
      event.key === "ArrowUp" ? Math.max(0, index - 1) :
      undefined;
    if (target !== undefined) {
      event.preventDefault();
      if (event.key === "ArrowUp" && index === 0 && searchable) searchRef.current?.focus();
      else focusOption(target);
    }
  }

  return (
    <div
      className="ds-field"
      ref={fieldRef}
      onKeyDown={handleKey}
      onBlur={(event) => {
        if (isOpen && event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) {
          dismiss();
        }
      }}
    >
      <label className="ds-field-label" id={`${id}-label`} htmlFor={id}>{label}</label>
      <div className="ds-dropdown-anchor">
        <button
          className="ds-field-control ds-dropdown-trigger"
          id={id}
          ref={triggerRef}
          type="button"
          disabled={disabled}
          aria-labelledby={`${id}-label ${id}-value`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          aria-controls={isOpen ? `${id}-panel` : undefined}
          onClick={() => isOpen ? dismiss(true) : open()}
        >
          <span className="ds-dropdown-value" id={`${id}-value`} data-placeholder={!selected}>
            <DropdownLabel text={selected?.label ?? placeholder ?? `Select ${label}`} />
          </span>
          <span className={`ds-field-icon ${isOpen ? "ds-field-dismiss" : "ds-field-chevron"}`} aria-hidden="true" />
        </button>
        {isOpen && (
          <div
            className="ds-dropdown-panel"
            data-filtered={Boolean(normalizedQuery)}
            id={`${id}-panel`}
            ref={panelRef}
            role="dialog"
            aria-labelledby={`${id}-label`}
            tabIndex={-1}
          >
            {searchable && (
              <div className="ds-dropdown-search">
                <span className="ds-field-icon ds-field-search" aria-hidden="true" />
                <input
                  ref={searchRef}
                  type="search"
                  aria-label={`Search ${label}`}
                  aria-controls={`${id}-results`}
                  placeholder={searchPlaceholder}
                  value={query}
                  onChange={(event) => {
                    setQuery(event.currentTarget.value);
                    optionsRef.current?.parentElement?.scrollTo({ top: 0 });
                  }}
                />
                {query && (
                  <button
                    className="ds-field-clear"
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setQuery("");
                      searchRef.current?.focus();
                    }}
                  >
                    <span className="ds-field-icon ds-field-dismiss" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
            <div id={`${id}-results`}>
              {matches.length > 0 ? (
                <ScrollFade className="ds-dropdown-scroll">
                  <div className="ds-dropdown-options" role="listbox" aria-labelledby={`${id}-label`} ref={optionsRef}>
                    {matches.map((option) => (
                      <button
                        className="ds-dropdown-option"
                        key={option.value}
                        type="button"
                        role="option"
                        aria-selected={value === option.value}
                        tabIndex={option.value === tabbableOption?.value ? 0 : -1}
                        onFocus={() => setFocusedValue(option.value)}
                        onClick={() => {
                          dismiss(true);
                          onChange(option.value);
                        }}
                      >
                        {value === option.value ? (
                          <>
                            <DropdownLabel text={option.label} />
                            <span className="ds-field-icon ds-field-selected" aria-hidden="true" />
                          </>
                        ) : option.label}
                      </button>
                    ))}
                  </div>
                </ScrollFade>
              ) : (
                <p className="ds-dropdown-empty" role="status">
                  {normalizedQuery
                    ? <><span>No Matching Results</span><span>Try another name or abbreviation.</span></>
                    : "No options available"}
                </p>
              )}
            </div>
            {request && (
              <button
                className="ds-dropdown-request"
                type="button"
                onClick={() => {
                  dismiss(true);
                  request.onClick();
                }}
              >
                {request.label}
              </button>
            )}
          </div>
        )}
      </div>
      {error && <span className="ds-field-error" id={`${id}-error`} role="alert">{error}</span>}
    </div>
  );
}

type NumericControlProps = {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
};

export type NumericDraft =
  | { status: "valid"; text: string; value: number }
  | { status: "incomplete"; text: string }
  | { status: "invalid"; text: string };

function readNumericDraft(input: HTMLInputElement, decimals?: number): NumericDraft {
  const { value: text, valueAsNumber: value, validity } = input;
  if (!validity.badInput && text === "") return { status: "incomplete", text };
  if (decimals !== undefined && (!/^(?:\d+|\d*\.\d+)$/.test(text) || (text.split(".")[1]?.length ?? 0) > decimals)) {
    return { status: "invalid", text };
  }
  if (validity.valid && Number.isFinite(value)) return { status: "valid", text, value };
  return { status: "invalid", text };
}

type NumericStepperProps = Omit<NumericControlProps, "value" | "onChange"> & {
  accessibleLabel?: string;
  hintId?: string;
  draft: NumericDraft;
  decimals?: number;
  onDraftChange: (draft: NumericDraft) => void;
  error?: string;
  showMaximum?: boolean;
  trailingControl?: ReactNode;
  variant?: "inline" | "field";
  placeholder?: string;
};

export function NumericStepper({
  label,
  accessibleLabel,
  hintId,
  draft,
  onDraftChange,
  min,
  max,
  step = 1,
  decimals,
  disabled,
  error,
  showMaximum = true,
  trailingControl,
  variant = "inline",
  placeholder,
}: NumericStepperProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [edited, setEdited] = useState(false);
  const message = disabled ? undefined : error ?? {
    valid: undefined,
    incomplete: variant === "inline" || edited ? "Enter a value." : undefined,
    invalid: `Enter a valid value from ${min} to ${max}.`,
  }[draft.status];

  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input || disabled) return;

    // A new range or step can change validity without an input event.
    const current = readNumericDraft(input, decimals);
    if (current.status !== draft.status || current.text !== draft.text ||
        (current.status === "valid" && draft.status === "valid" && current.value !== draft.value)) {
      onDraftChange(current);
    }
  }, [disabled, draft, min, max, step, decimals, onDraftChange]);

  function stepInput(direction: "up" | "down") {
    const input = inputRef.current;
    if (!input || disabled) return;
    if (direction === "up") input.stepUp();
    else input.stepDown();
    setEdited(true);
    if (decimals !== undefined && input.validity.valid) input.value = input.valueAsNumber.toFixed(decimals);
    onDraftChange(readNumericDraft(input, decimals));
    input.focus();
  }

  const control = (
    <input
      ref={inputRef}
      id={id}
      className={variant === "field" ? "ds-field-control ds-number-input" : "ds-stepper-value"}
      placeholder={placeholder}
      type="number"
      inputMode={step < 1 ? "decimal" : "numeric"}
      value={draft.text}
      min={min}
      max={max}
      step={step}
      required
      disabled={disabled}
      aria-invalid={message ? true : undefined}
      aria-label={accessibleLabel}
      aria-describedby={[hintId, showMaximum ? `${id}-maximum` : "", message ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined}
      onInput={(event) => {
        setEdited(true);
        onDraftChange(readNumericDraft(event.currentTarget, decimals));
      }}
      onBlur={event => {
        if (decimals === undefined) return;
        const input = event.currentTarget;
        const current = readNumericDraft(input, decimals);
        if (current.status !== "valid") return;
        input.value = current.value.toFixed(decimals);
        onDraftChange({ ...current, text: input.value });
      }}
    />
  );

  return (
    <div className={variant === "field" ? "ds-field" : "ds-stepper"}>
      {variant === "field" ? <>
        <label className="ds-field-label" htmlFor={id}>{label}</label>
        <div className="ds-number-field">
          {control}
          <span className="ds-number-arrows">
            {(["up", "down"] as const).map(direction => (
              <button key={direction} type="button" tabIndex={-1} disabled={disabled}
                aria-label={(direction === "up" ? "Increase " : "Decrease ") + label}
                onClick={() => stepInput(direction)} />
            ))}
          </span>
        </div>
      </> : <div className="ds-stepper-row">
        <label className="ds-stepper-label" htmlFor={id}>{label}</label>
        <div className="ds-stepper-values">
          {control}
          {showMaximum && (
            <>
              <span aria-hidden="true">/</span>
              <span className="ds-stepper-value" id={`${id}-maximum`} aria-label={`Maximum ${max}`}>{max}</span>
            </>
          )}
        </div>
        {trailingControl}
      </div>}
      {message && <span id={`${id}-error`} className="ds-field-error" aria-live="polite">{message}</span>}
    </div>
  );
}

export function Slider({ label, value, onChange, min, max, step = 1, disabled }: NumericControlProps) {
  const ratio = max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;

  return (
    <input
      className="ds-slider"
      type="range"
      aria-label={label}
      style={{ "--slider-ratio": ratio } as CSSProperties}
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
    />
  );
}

type LockToggleProps = {
  label: string;
  locked: boolean;
  onChange: (locked: boolean) => void;
  disabled?: boolean;
};

export function LockToggle({ label, locked, onChange, disabled }: LockToggleProps) {
  return (
    <button
      className="ds-lock"
      type="button"
      aria-label={label}
      aria-pressed={locked}
      disabled={disabled}
      onClick={() => onChange(!locked)}
    >
      <span className={`ds-field-icon ${locked ? "ds-field-lock-closed" : "ds-field-lock-open"}`} aria-hidden="true" />
    </button>
  );
}
