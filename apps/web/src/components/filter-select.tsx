interface FilterSelectProps {
  label: string;
  value: string;
  /** Pairs of value and label. An empty value means no filter. */
  options: (readonly [value: string, label: string])[];
  onChange: (value: string) => void;
}

export function FilterSelect({ label, value, options, onChange }: FilterSelectProps) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-muted">{label}</span>
      <select
        value={value}
        onChange={({ target }) => onChange(target.value)}
        className="max-w-60 rounded-md border border-field bg-surface px-2 py-1.5 text-base"
      >
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>
            {optionLabel}
          </option>
        ))}
      </select>
    </label>
  );
}
