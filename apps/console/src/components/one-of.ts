/** `raw` when it is one of `values`, else null: a filter read back from a URL, as its own type. */
export function oneOf<V extends string>(
  values: readonly V[],
  raw: string | null | undefined,
): V | null {
  return values.find((value) => value === raw) ?? null;
}
