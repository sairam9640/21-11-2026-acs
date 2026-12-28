/**
 * Metres between the router and a Wi-Fi device, worked out from the signal. Walls, doors and the phone itself
 * change the signal as well, so this is only a rough figure and is always shown with "about".
 */
export function aboutMetres(dbm: number | null | undefined, band: string | null | undefined): number | null {
  if (dbm == null || !Number.isFinite(dbm) || dbm >= 0 || dbm < -120) return null;
  const atOneMetre = /5/.test(String(band || '')) ? -47 : -40;
  const metres = 10 ** ((atOneMetre - dbm) / 30);
  return metres < 1 ? 1 : metres < 10 ? Math.round(metres) : Math.min(60, Math.round(metres / 5) * 5);
}
