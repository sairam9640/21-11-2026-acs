import { io, Socket } from 'socket.io-client';
import { api } from './api.js';

let socketInstance: Socket | null = null;

function getSocketBaseUrl(): string | undefined {
  const configured =
    (import.meta as any).env?.VITE_API_BASE_URL ||
    (import.meta as any).env?.VITE_API_URL ||
    '';
  if (!configured) return undefined; // Same origin (works seamlessly behind Nginx /socket.io/)
  return configured.replace(/\/$/, '').replace(/\/api\/v1$/, '');
}

export function getRealtimeSocket(): Socket | null {
  const token = api.getToken();
  if (!token) return null;

  if (!socketInstance) {
    const baseUrl = getSocketBaseUrl();
    socketInstance = io(baseUrl || undefined, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 2000,
      reconnectionAttempts: 10,
    });
  }
  return socketInstance;
}

export function subscribeTenantRealtime(
  tenantSlug: string | undefined,
  onEvent: (eventName: string, payload: any) => void
): () => void {
  const socket = getSocketBaseUrl() !== undefined ? getRealtimeSocket() : getRealtimeSocket();
  if (!socket || !tenantSlug) return () => {};

  const joinRoom = () => {
    socket.emit('join:tenant', tenantSlug);
  };

  if (socket.connected) {
    joinRoom();
  }
  socket.on('connect', joinRoom);

  const events = ['cwmp:inform', 'fleet:liveness', 'snmp:update', 'snmp:alarm', 'network:alarm'];
  const listeners = events.map((evt) => {
    const fn = (data: any) => onEvent(evt, data);
    socket.on(evt, fn);
    return { evt, fn };
  });

  return () => {
    socket.off('connect', joinRoom);
    for (const { evt, fn } of listeners) {
      socket.off(evt, fn);
    }
  };
}
