"use client";

import {
  cloneElement,
  createContext,
  isValidElement,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { Button } from "@/components/Button";
import { cn } from "@/lib/utils";

/**
 * The tick on a form's "sent" screen. It draws itself once: the ring, then the
 * tick. With reduced motion it is simply there.
 */
export function SuccessTick({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={cn("tick-draw h-9 w-9 text-accent", className)}
    >
      <circle cx="18" cy="18" r="16" pathLength={1} />
      <path d="M11 18.5l4.8 4.8L25.5 13" pathLength={1} />
    </svg>
  );
}

/**
 * A form's send button. While the form is on its way the button fills from the
 * left like a progress bar and says so; it cannot be pressed twice.
 */
export function SubmitButton({
  pending,
  children,
  pendingLabel = "Sending…",
  className,
}: {
  pending: boolean;
  children: ReactNode;
  pendingLabel?: string;
  className?: string;
}) {
  return (
    <Button
      type="submit"
      size="lg"
      disabled={pending}
      aria-busy={pending || undefined}
      data-pending={pending || undefined}
      className={cn("send-btn data-[pending]:disabled:opacity-100", className)}
    >
      {pending ? pendingLabel : children}
    </Button>
  );
}

/** What a form's server action sends back when one answer needs fixing. */
type Fault = { field?: string; error: string };
const FaultContext = createContext<Fault | null>(null);

/**
 * Wraps a form so each field can show the server's message beside itself.
 * Pass it the form's action state; nothing shows while the form is fine.
 */
export function FormFault({
  state,
  children,
}: {
  state: { ok: true } | { ok: false; error: string; field?: string } | null | undefined;
  children: ReactNode;
}) {
  // The same object for as long as the server's answer stands, so a field can
  // tell a fresh fault from the one its owner has already started fixing.
  const fault = state && !state.ok ? state : null;
  return <FaultContext.Provider value={fault}>{children}</FaultContext.Provider>;
}

/**
 * One labelled field: the label above, a mark when it can be left blank, the
 * fault beside the field it is about, and the hint underneath.
 *
 * A field is marked "optional" unless it is required. Pass optional={false}
 * for one that is only sometimes needed, and say when in the hint.
 */
export function Field({
  label,
  name,
  required,
  optional,
  hint,
  children,
}: {
  label: string;
  name: string;
  required?: boolean;
  optional?: boolean;
  hint?: ReactNode;
  children: ReactNode;
}) {
  const fault = useContext(FaultContext);
  // Typing in the field puts the message away: it has been read.
  const [answered, setAnswered] = useState<Fault | null>(null);
  const error = fault && fault.field === name && answered !== fault ? fault.error : undefined;

  const hintId = hint ? `${name}-hint` : undefined;
  const errorId = error ? `${name}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;
  const control =
    describedBy && isValidElement(children)
      ? cloneElement(children as ReactElement<Record<string, unknown>>, {
          "aria-describedby": describedBy,
          ...(error ? { "aria-invalid": true } : null),
        })
      : children;
  const mark = () => {
    if (fault && fault.field === name) setAnswered(fault);
  };

  return (
    <div className="flex flex-col gap-2" data-fault={error ? "" : undefined} onInput={mark} onChange={mark}>
      <label htmlFor={name} className="field-label">
        {label}
        {required ? (
          <span className="ml-1 text-accent-text" aria-hidden>
            *
          </span>
        ) : (
          optional !== false && <span className="ml-1.5 text-xs font-normal text-mute">optional</span>
        )}
      </label>
      {control}
      {error && (
        <p id={errorId} className="text-sm font-medium text-accent-text">
          {error}
        </p>
      )}
      {hint && (
        <p id={hintId} className="text-xs text-mute">
          {hint}
        </p>
      )}
    </div>
  );
}

/**
 * The screen a form turns into once it has been sent. It comes into view and
 * takes focus, so nobody is left looking at where the form used to end.
 */
export function SuccessCard({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
    el.focus({ preventScroll: true });
  }, []);
  return (
    <div ref={ref} tabIndex={-1} role="status" className="card p-8 text-center focus:outline-none sm:p-10">
      <SuccessTick className="mx-auto" />
      {children}
    </div>
  );
}
