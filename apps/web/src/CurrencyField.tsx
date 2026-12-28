import { CURRENCIES } from "@bedamu/shared";

const names = new Intl.DisplayNames("en", { type: "currency" });

export function CurrencyField({
  value,
  onChange,
}: {
  value: string;
  onChange: (currency: string) => void;
}) {
  return (
    <div>
      <label htmlFor="currency">Currency</label>
      <select
        id="currency"
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      >
        {CURRENCIES.map((code) => (
          <option key={code} value={code}>
            {code} {names.of(code)}
          </option>
        ))}
      </select>
    </div>
  );
}
