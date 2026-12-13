/**
 * Maps a stored string to its domain enum member, throwing on an unknown value
 * rather than letting it through as a plain string (conventions §8.4).
 */
export function parseEnum<E extends Record<string, string>>(
  enumObject: E,
  value: string,
): E[keyof E] {
  const members = Object.values(enumObject);
  if (!members.includes(value)) {
    throw new Error(`Unknown enum value "${value}"; expected one of ${members.join(', ')}`);
  }
  return value as E[keyof E];
}

/**
 * A value from the generated API client (Orval's string union) as its contracts enum member, with
 * no run-time check: the compiler does it. The parameter takes only the enum's own values, so when
 * the server adds a value and the client is regenerated, every call site whose union grew fails to
 * compile until the enum knows it. The other way, an enum member is already assignable to the union.
 */
export function fromWire<E extends Record<string, string>>(
  _enumObject: E,
  value: `${E[keyof E]}`,
): E[keyof E] {
  return value as E[keyof E];
}
