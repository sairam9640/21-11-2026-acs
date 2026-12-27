/** One place that decides how a connection's VLAN is shown and saved. An unknown VLAN is never turned into a number. */
const valid = (id: any) => Number.isInteger(Number(id)) && Number(id) >= 1 && Number(id) <= 4094;

const isUntagged = (wan: any) =>
  wan?.vlanMode === 'UNTAG' || wan?.vlanMode === 'TRANSPARENT' || (wan?.vlanEnabled === false && !valid(wan?.vlanId));

/** Picks the first source that really knows the VLAN: usually the router's connection, then the customer record. */
export function knownVlan(...sources: any[]): any | undefined {
  return sources.find((w) => w && (isUntagged(w) || valid(w.vlanId)));
}

export function vlanLabel(...sources: any[]): string {
  const wan = knownVlan(...sources);
  if (!wan) return 'Not reported';
  if (isUntagged(wan)) return 'No VLAN';
  const note = wan.vlanSource === 'record' ? ' (from customer record)' : wan.vlanSource === 'saved' ? ' (last known)' : '';
  return `VLAN ${wan.vlanId}${note}`;
}

/** Text for a VLAN input. Blank means "not known". */
export function vlanInput(...sources: any[]): string {
  const wan = knownVlan(...sources);
  return wan && !isUntagged(wan) ? String(wan.vlanId) : '';
}

export function isVlanInputValid(text: any): boolean {
  return String(text ?? '').trim() === '' || valid(text);
}

/** Fields to send. A blank number with tagging on sends nothing, so the router keeps the VLAN it has. */
export function vlanFields(text: any, mode: 'TAG' | 'UNTAG' | 'TRANSPARENT' = 'TAG'): Record<string, any> {
  if (mode !== 'TAG') return { vlanMode: mode, vlanEnabled: false, vlanId: 0 };
  return valid(text) ? { vlanMode: 'TAG', vlanEnabled: true, vlanId: Number(text) } : {};
}
