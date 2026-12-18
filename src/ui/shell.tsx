import type { MouseEventHandler, ReactNode } from "react";
import { useId, useRef } from "react";
import { brandMarks, matrixImages } from "./assets";
import { Toggle } from "./actions";
import "./shell.css";
import "./page.css";

export type Appearance = keyof typeof matrixImages;

export function MatrixBackground({ appearance }: { appearance: Appearance }) {
  const image = matrixImages[appearance];

  return (
    <img
      className="site-matrix"
      src={image.src}
      width={image.width}
      height={image.height}
      alt=""
      decoding="async"
    />
  );
}

type SiteHeaderProps = {
  homeHref: string;
  accent?: keyof typeof brandMarks;
  onHomeClick?: MouseEventHandler<HTMLAnchorElement>;
  controls: ReactNode;
  notice?: ReactNode;
  settingsId: string;
};

export function SiteHeader({ homeHref, accent = "purple", onHomeClick, controls, settingsId, notice }: SiteHeaderProps) {
  return (
    <header className="site-header site-gutters">
      <a href={homeHref} onClick={onHomeClick} className="site-brand">
        <span className="site-brand__ring">
          <img src={brandMarks[accent].src} alt="" width="40" height="40" />
        </span>
        <span>Graduatz</span>
      </a>
      {notice}
      <div className="site-header__controls">
        <div className="site-header__tray">{controls}</div>
        <button
          type="button"
          className="site-icon-button"
          aria-label="Settings"
          popoverTarget={settingsId}
        >
          <span className="site-icon site-icon--settings" aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}

type SettingsPanelProps = {
  id: string;
  children: ReactNode;
  onOpenChange: (open: boolean) => void;
};

export function SettingsPanel({ id, children, onOpenChange }: SettingsPanelProps) {
  const titleId = useId();
  const closeButton = useRef<HTMLButtonElement>(null);

  return (
    <section
      id={id}
      popover="auto"
      role="dialog"
      aria-labelledby={titleId}
      className="site-settings"
      onToggle={(event) => {
        // React also delivers toggle events from the nested confirmation dialog.
        if (event.target !== event.currentTarget) return;
        const open = event.newState === "open";
        if (open) closeButton.current?.focus({ preventScroll: true });
        onOpenChange(open);
      }}
    >
      <header className="site-settings__header">
        <div>
          <h2 id={titleId}>Settings</h2>
          <p>Make Graduatz feel like your own.</p>
        </div>
        <button
          type="button"
          className="site-icon-button"
          aria-label="Close settings"
          popoverTarget={id}
          popoverTargetAction="hide"
          ref={closeButton}
        >
          <span className="site-icon site-icon--close" aria-hidden="true" />
        </button>
      </header>
      {children}
    </section>
  );
}

export function SiteFooter({ children }: { children?: ReactNode }) {
  return (
    <footer className="site-footer site-gutters">
      <span>Graduatz – Smart Academic Planner © 2026</span>
      {children}
    </footer>
  );
}

export function PreferenceControls({ showPet, setShowPet, appearance, setAppearance }: {
  showPet: boolean;
  setShowPet: (show: boolean) => void;
  appearance: Appearance;
  setAppearance: (appearance: Appearance) => void;
}) {
  return <>
    <Toggle label="Show Pet" checked={showPet} onChange={setShowPet}
      icon={showPet && <span className="site-icon site-icon--check" />} />
    <Toggle label={appearance === "dark" ? "Dark" : "Light"} accessibleLabel="Dark appearance"
      checked={appearance === "dark"} onChange={dark => setAppearance(dark ? "dark" : "light")}
      icon={<span className={"site-icon site-icon--" + (appearance === "dark" ? "moon" : "sun")} />} />
  </>;
}
