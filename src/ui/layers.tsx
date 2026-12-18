import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import "./layers.css";

type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: ReactNode;
  actions?: ReactNode;
  icon?: ReactNode;
  closeLabel?: string;
};

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  actions,
  icon = <span className="dialog-emblem-icon" />,
  closeLabel = "Close dialog",
}: DialogProps) {
  const element = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useLayoutEffect(() => {
    const dialog = element.current;
    if (!dialog) return;

    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={element}
      className="graduatz-dialog"
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (open && !element.current?.open) onClose();
      }}
    >
      <div className="dialog-content">
        <div className="dialog-controls">
          {icon && <span className="dialog-emblem" aria-hidden="true">{icon}</span>}
          <button type="button" className="layer-close" aria-label={closeLabel} onClick={onClose}>
            <span className="layer-close-icon" aria-hidden="true" />
          </button>
        </div>
        <div className="dialog-copy">
          <h2 id={titleId}>{title}</h2>
          {description && <p id={descriptionId}>{description}</p>}
        </div>
        {children}
        {actions && <div className="dialog-actions">{actions}</div>}
      </div>
    </dialog>
  );
}

type ScrollFadeProps = {
  children: ReactNode;
  /** Applied to the native scroller. Set the component's max block size here. */
  className?: string;
  label?: string;
};

export function ScrollFade({ children, className, label }: ScrollFadeProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ top: false, bottom: false });

  const updateEdges = useCallback(() => {
    const element = scroller.current;
    if (!element) return;

    const top = element.scrollTop > 1;
    const bottom = element.scrollHeight - element.clientHeight - element.scrollTop > 1;
    setEdges((current) => current.top === top && current.bottom === bottom ? current : { top, bottom });
  }, []);

  useLayoutEffect(() => {
    if (!scroller.current || !content.current) return;

    updateEdges();
    const observer = new ResizeObserver(updateEdges);
    observer.observe(scroller.current);
    observer.observe(content.current);
    return () => observer.disconnect();
  }, [updateEdges]);

  return (
    <div
      className="scroll-fade"
      data-top-fade={edges.top || undefined}
      data-bottom-fade={edges.bottom || undefined}
    >
      <div
        ref={scroller}
        className={className ? `scroll-fade-viewport ${className}` : "scroll-fade-viewport"}
        role={label ? "region" : undefined}
        aria-label={label}
        tabIndex={label ? 0 : undefined}
        onScroll={updateEdges}
      >
        <div ref={content} className="scroll-fade-content">{children}</div>
      </div>
    </div>
  );
}

type OverviewMetric = {
  label: string;
  value: ReactNode;
  tone?: "success" | "error";
};

type FloatingOverviewProps = {
  items: readonly OverviewMetric[];
  title?: string;
  hidden?: boolean;
  onDismiss?: () => void;
  beforeTargetOnly?: boolean;
} & (
  | { placement?: "viewport"; targetRef: RefObject<Element | null> }
  | { placement: "contained"; targetRef?: never }
);

export function FloatingOverview({
  targetRef,
  placement = "viewport",
  items,
  title = "Floating overview",
  hidden = false,
  onDismiss,
  beforeTargetOnly = false,
}: FloatingOverviewProps) {
  const [summaryOutsideViewport, setSummaryOutsideViewport] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [keyboardShowing, setKeyboardShowing] = useState(false);

  useEffect(() => {
    const target = targetRef?.current;
    if (!target || !("IntersectionObserver" in window)) return;

    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setSummaryOutsideViewport(!entry.isIntersecting && (!beforeTargetOnly || entry.boundingClientRect.top > 0));
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [targetRef, beforeTargetOnly]);

  useEffect(() => {
    if (placement === "contained") return;
    const viewport = window.visualViewport;
    if (!viewport) return;

    function readKeyboard() {
      const editing = document.activeElement?.matches(
        'textarea, [contenteditable="true"], input:is([type="text"], [type="number"], [type="search"], [type="tel"], [type="email"], :not([type]))',
      );
      setKeyboardShowing(Boolean(editing && viewport && viewport.scale === 1 &&
        Math.ceil(viewport.height) < window.innerHeight));
    }

    viewport.addEventListener("resize", readKeyboard);
    readKeyboard();
    return () => viewport.removeEventListener("resize", readKeyboard);
  }, [placement]);

  const visible = (placement === "contained" || summaryOutsideViewport) && !dismissed && !hidden && !keyboardShowing && !!items.length;
  const panel = useRef<HTMLDivElement>(null);
  const [covered, setCovered] = useState(false);
  useLayoutEffect(() => {
    const element = panel.current;
    if (!visible || !beforeTargetOnly || !element || !("IntersectionObserver" in window)) return;
    // Observe just the band occupied by the panel. Visibility preserves its geometry while hidden.
    let observer: IntersectionObserver | undefined;
    function checkFocus() {
      observer?.disconnect();
      const field = document.activeElement;
      if (!field?.closest("main") || field.closest(".floating-overview") || !element) {
        setCovered(false);
        return;
      }
      const top = Math.max(0, Math.floor(element.getBoundingClientRect().top));
      observer = new IntersectionObserver(([item]) => {
        if (item && item.target === document.activeElement) setCovered(item.isIntersecting);
      }, { rootMargin: "-" + top + "px 0px 0px" });
      observer.observe(field);
    }
    checkFocus();
    document.addEventListener("focusin", checkFocus);
    document.addEventListener("focusout", checkFocus);
    window.addEventListener("resize", checkFocus);
    return () => {
      observer?.disconnect();
      document.removeEventListener("focusin", checkFocus);
      document.removeEventListener("focusout", checkFocus);
      window.removeEventListener("resize", checkFocus);
    };
  }, [visible, beforeTargetOnly]);

  if (!visible) return null;

  return (
    <aside className="floating-overview" data-placement={placement} aria-label={title}
      style={covered ? { visibility: "hidden" } : undefined}>
      <div ref={panel} className="floating-overview-panel">
        <dl className="floating-overview-metrics">
          {items.map(({ label, value, tone }) => (
            <div key={label} className="floating-overview-metric">
              <dt>{label}</dt>
              <dd data-tone={tone}>{value}</dd>
            </div>
          ))}
        </dl>
        <button
          type="button"
          className="layer-close floating-overview-dismiss"
          aria-label="Dismiss overview"
          onClick={() => {
            setDismissed(true);
            onDismiss?.();
          }}
        >
          <span className="layer-close-icon" aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
