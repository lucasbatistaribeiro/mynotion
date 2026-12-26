import { type ReactNode, useId } from 'react'

export function Setting({ label, hint, children }: { label: string; hint?: string; children(id: string): ReactNode }) {
  const id = useId()
  return (
    <div className="setting">
      <div>
        <label htmlFor={id}>{label}</label>
        {hint && <small>{hint}</small>}
      </div>
      {children(id)}
    </div>
  )
}

/** Uma configuração de ligar e desligar. */
export const CheckSetting = ({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange(checked: boolean): void }) => (
  <Setting label={label} hint={hint}>
    {(id) => <input id={id} type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />}
  </Setting>
)

/** Uma configuração escolhida numa lista. */
export const ChoiceSetting = <T extends string>({ label, hint, value, options, onChange }: { label: string; hint?: string; value: T; options: Record<T, string>; onChange(value: T): void }) => (
  <Setting label={label} hint={hint}>
    {(id) => (
      <select id={id} value={value} onChange={(event) => onChange(event.target.value as T)}>
        {(Object.keys(options) as T[]).map((key) => (
          <option key={key} value={key}>
            {options[key]}
          </option>
        ))}
      </select>
    )}
  </Setting>
)
