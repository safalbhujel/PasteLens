import { useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { X, ChevronDown, RotateCcw, type LucideIcon } from "lucide-react";

export function Button({
  icon: Icon,
  children,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon?: LucideIcon }) {
  const label = props["aria-label"];
  return (
    <button
      title={label}
      type="button"
      className={`button ${children ? "" : "icon-button"} ${className}`}
      {...props}
    >
      {Icon && <Icon size={16} aria-hidden="true" />}
      {children}
    </button>
  );
}
export function Modal({
  title,
  open,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay" />
        <Dialog.Content
          className={`modal ${wide ? "wide" : ""}`}
          aria-describedby={undefined}
        >
          <header>
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button icon={X} aria-label="Close dialog" />
            </Dialog.Close>
          </header>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export type Action = {
  name: string;
  run: () => void;
  key?: string;
  disabled?: boolean;
};
export function Menu({
  label,
  icon: Icon,
  actions,
  mobile = false,
}: {
  label: string;
  icon?: LucideIcon;
  actions: Action[];
  mobile?: boolean;
}) {
  return (
    <Dropdown.Root>
      <Dropdown.Trigger asChild>
        <Button
          className={mobile ? "mobile-menu" : ""}
          icon={Icon}
          aria-label={label}
        >
          {!Icon && label}
        </Button>
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content className="menu" sideOffset={7} align="start">
          {actions.map((action, index) => (
            <Dropdown.Item
              className="menu-item"
              key={action.name + index}
              disabled={action.disabled}
              onSelect={action.run}
            >
              {action.name}
              {action.key && <kbd>{action.key}</kbd>}
            </Dropdown.Item>
          ))}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
export function NumberField({
  label,
  value,
  min = 0,
  max = 16384,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (number: number) => void;
}) {
  return (
    <Field label={label}>
      <input
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(e) =>
          onChange(Math.max(min, Math.min(max, Number(e.target.value))))
        }
      />
    </Field>
  );
}
export function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: (string | [string, string])[];
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label}>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((o) => {
          const [value, text] = typeof o === "string" ? [o, o] : o;
          return (
            <option key={value} value={value}>
              {text}
            </option>
          );
        })}
      </select>
    </Field>
  );
}
export function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}
export function Slider({
  label,
  value,
  onChange,
  onCommit,
  min = 0,
  max = 100,
  reset = 0,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  onCommit?: () => void;
  min?: number;
  max?: number;
  reset?: number;
}) {
  return (
    <div className="slider">
      <div>
        <label htmlFor={`slider-${label}`}>{label}</label>
        <input
          aria-label={label + " value"}
          type="number"
          min={min}
          max={max}
          value={value}
          onChange={(e) =>
            onChange(Math.max(min, Math.min(max, Number(e.target.value))))
          }
          onBlur={onCommit}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
        <Button
          icon={RotateCcw}
          aria-label={"Reset " + label}
          onClick={() => {
            onChange(reset);
            onCommit?.();
          }}
        />
      </div>
      <input
        id={`slider-${label}`}
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onCommit}
        onBlur={onCommit}
        onKeyUp={onCommit}
      />
    </div>
  );
}
export function Section({
  title,
  children,
  initial = true,
}: {
  title: string;
  children: ReactNode;
  initial?: boolean;
}) {
  const [open, setOpen] = useState(initial);
  return (
    <section className="section">
      <button
        className="section-title"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {title}
        <ChevronDown size={14} className={open ? "" : "closed"} />
      </button>
      {open && <div className="section-body">{children}</div>}
    </section>
  );
}
