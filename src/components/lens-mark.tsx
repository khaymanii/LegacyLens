import { cn } from "@/lib/utils";

export function LensMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={cn("h-4 w-4", className)}
    >
      <circle
        cx="10.5"
        cy="10.5"
        r="6.4"
        stroke="currentColor"
        strokeWidth="1.2"
        opacity=".9"
      />
      <path
        d="m15.3 15.3 4.1 4.1"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <circle cx="10.5" cy="10.5" r="2" stroke="currentColor" strokeWidth="1" />
      <circle cx="10.5" cy="10.5" r=".9" fill="currentColor" />
      <path
        d="M10.5 4.1v2M16.9 10.5h-2M10.5 14.9v2M6.1 10.5h-2"
        stroke="currentColor"
        strokeWidth=".75"
        strokeLinecap="round"
        opacity=".55"
      />
    </svg>
  );
}
