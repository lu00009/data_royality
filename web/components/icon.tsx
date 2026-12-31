const paths = {
  check: "M4 12.5l5 5L20 6.5",
  alert: "M12 8v5m0 3.5v.01M12 3l9.5 17h-19L12 3z",
  info: "M12 11v6m0-9.5v.01M12 21a9 9 0 100-18 9 9 0 000 18z",
  clock: "M12 7v5l3.5 2M12 21a9 9 0 100-18 9 9 0 000 18z",
  model: "M7 7h10v10H7zM10 3v4m4-4v4m-4 10v4m4-4v4M3 10h4m-4 4h4m10-4h4m-4 4h4",
  data: "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zm0 0v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3",
  protocol: "M4 20h16M6 17v-7m4 7v-7m4 7v-7m4 7v-7M3 10l9-6 9 6H3z",
  circle: "M12 20a8 8 0 100-16 8 8 0 000 16z",
};

export type IconName = keyof typeof paths;

/** Decorative: always place it next to text that says the same thing. */
export function Icon({ name, className = "" }: { name: IconName; className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`size-5 shrink-0 ${className}`}
    >
      <path d={paths[name]} />
    </svg>
  );
}
