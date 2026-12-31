import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";

const control = "mt-1 block min-h-11 w-full rounded-lg border border-ink/40 bg-white px-3 py-2";

type Common = { id: string; label: string; hint?: ReactNode };

function Wrapper({ id, label, hint, children }: Common & { children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-sm text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

export function TextField({ label, hint, ...input }: Common & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Wrapper id={input.id} label={label} hint={hint}>
      <input aria-describedby={hint ? `${input.id}-hint` : undefined} className={control} {...input} />
    </Wrapper>
  );
}

export function SelectField({ label, hint, ...select }: Common & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Wrapper id={select.id} label={label} hint={hint}>
      <select aria-describedby={hint ? `${select.id}-hint` : undefined} className={control} {...select} />
    </Wrapper>
  );
}
