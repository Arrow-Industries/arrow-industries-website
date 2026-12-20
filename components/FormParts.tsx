import type { ReactNode } from "react";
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
