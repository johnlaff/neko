import { type ComponentProps, useState } from "react";
import { DOTS } from "./format.ts";
import { useValuesHidden } from "./privacy.ts";

/**
 * A field with an amount in it, typed or brought from the bank or the sheet. While values are hidden
 * it reads as dots, like every other amount, until the owner goes into it to type. The form it is in
 * stays open, with what was typed.
 */
export const AmountInput = ({
  value,
  onFocus,
  onBlur,
  ...rest
}: Omit<ComponentProps<"input">, "value"> & { value: string }) => {
  const hidden = useValuesHidden();
  const [inside, setInside] = useState(false);
  return (
    <input
      {...rest}
      value={hidden && !inside && value !== "" ? DOTS : value}
      onFocus={(e) => {
        setInside(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setInside(false);
        onBlur?.(e);
      }}
    />
  );
};
