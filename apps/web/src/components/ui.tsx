import { Component, type FC, type ReactNode } from "react";

export const Card: FC<{ children: ReactNode; className?: string }> = ({ children, className = "" }) => (
  <div
    className={`rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800 ${className}`}
  >
    {children}
  </div>
);

export const Button: FC<{
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "danger";
  type?: "button" | "submit";
  disabled?: boolean;
}> = ({ children, onClick, variant = "secondary", type = "button", disabled = false }) => {
  const styles = {
    primary: "bg-slate-900 text-white hover:bg-slate-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400",
    secondary:
      "bg-white text-slate-800 ring-1 ring-slate-300 hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-700 dark:hover:bg-slate-700",
    danger: "bg-red-600 text-white hover:bg-red-500",
  }[variant];
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`rounded-lg px-3 py-1.5 text-sm font-medium disabled:opacity-50 ${styles}`}
    >
      {children}
    </button>
  );
};

export const Field: FC<{ label: string; children: ReactNode }> = ({ label, children }) => (
  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
    {label}
    <div className="mt-1">{children}</div>
  </label>
);

export const inputClass =
  "w-full rounded-lg border-0 bg-white px-2.5 py-1.5 text-sm text-slate-900 ring-1 ring-slate-300 focus:ring-2 focus:ring-sky-500 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-700";

export const Muted: FC<{ children: ReactNode }> = ({ children }) => (
  <p className="text-sm text-slate-600 dark:text-slate-400">{children}</p>
);

/** React has no hook for error boundaries, so it's a class. */
export class ErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    console.error(error);
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
