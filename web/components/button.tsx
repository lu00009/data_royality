import type { ButtonHTMLAttributes } from "react";

const base =
  "min-h-11 items-center justify-center gap-2 rounded-lg px-4 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50";

export const buttonStyles = {
  primary: `${base} bg-ink text-white hover:bg-dataset disabled:hover:bg-ink`,
  secondary: `${base} border border-ink/30 bg-white hover:border-ink`,
};

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { look?: keyof typeof buttonStyles };

export function Button({ look = "primary", className = "", type = "button", ...props }: Props) {
  return <button type={type} className={`inline-flex ${buttonStyles[look]} ${className}`} {...props} />;
}
