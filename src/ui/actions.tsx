import type { ComponentPropsWithoutRef, ReactNode } from "react";
import "./actions.css";

type ButtonProps = ComponentPropsWithoutRef<"button"> & {
  variant?: "primary" | "secondary" | "tab";
  compact?: boolean;
};

export function Button({
  variant = "primary",
  compact = false,
  type = "button",
  className = "",
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      className={`ui-button ${className}`}
      data-variant={variant}
      data-compact={compact || undefined}
    />
  );
}

type ToggleProps = {
  label: string;
  accessibleLabel?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  icon?: ReactNode;
  disabled?: boolean;
};

export function Toggle({ label, accessibleLabel, checked, onChange, icon, disabled }: ToggleProps) {
  return (
    <label className="ui-toggle">
      <span>{label}</span>
      <button
        type="button"
        className="ui-toggle__track"
        role="switch"
        disabled={disabled}
        aria-label={accessibleLabel ?? label}
        aria-checked={checked}
        onClick={() => onChange(!checked)}
      >
        <span className="ui-toggle__thumb" aria-hidden="true">{icon}</span>
      </button>
    </label>
  );
}
