/** Devices that are connected now. The list also holds devices that were here before; those never count. */
export const connectedNow = (clients: any[] | undefined | null): any[] =>
  (clients || []).filter((c) => c && c.connected !== false && c.active !== false && c.status !== 'Offline');

export const clientCounts = (clients: any[] | undefined | null) => {
  const now = connectedNow(clients);
  const on = (band: string) => now.filter((c) => (c.band || c.interfaceType) === band).length;
  return { wifiClients24: on('2.4GHz'), wifiClients5: on('5GHz'), lanClients: on('Ethernet'), totalClientsConnected: now.length, lanHostCount: now.length };
};
