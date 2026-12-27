/** Escapes text typed by a user so it can be searched for literally inside a RegExp. */
export const escapeRegex = (value: unknown): string => String(value ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Matches a MAC address however it was typed or stored (colons, dashes, dots or none), whole value only. */
export const exactMacRegex = (mac: string): RegExp | null => {
  const hex = String(mac || '').replace(/[^0-9a-f]/gi, '');
  return hex.length === 12 ? new RegExp(`^${hex.split('').join('[:.-]?')}$`, 'i') : null;
};
