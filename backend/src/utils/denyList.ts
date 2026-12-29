/** The router's own list of devices kept off the internet (TR-181 Device.Hosts.AccessControl). */
export const cleanMac = (mac: unknown): string => {
  const hex = String(mac || '').replace(/[^0-9a-f]/gi, '').toUpperCase();
  return hex.length === 12 ? hex.match(/../g)!.join(':') : '';
};
const yes = (v: unknown) => /^(1|true)$/i.test(String(v));

export const denyRows = (raw: Record<string, any>) =>
  Object.keys(raw || {})
    .map((k) => k.match(/^(Device\.Hosts\.AccessControl\.\d+\.)PhysAddress$/)?.[1])
    .filter(Boolean)
    .map((path) => ({ path: path!, mac: cleanMac(raw[`${path}PhysAddress`]), denied: yes(raw[`${path}Enable`]) && String(raw[`${path}AccessPolicy`] || '') === 'Deny' }));

/** null when the router keeps no such list, so nothing is known from it */
export const deniedByRouter = (raw: Record<string, any>): Set<string> | null => {
  const list = denyRows(raw);
  return list.length ? new Set(list.filter((r) => r.denied).map((r) => r.mac)) : null;
};
