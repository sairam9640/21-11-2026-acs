import dgram from 'dgram';
import crypto from 'crypto';

const STUN_BINDING_REQUEST = 0x0001;
const STUN_BINDING_RESPONSE = 0x0101;
const STUN_MAGIC_COOKIE = 0x2112a442;
const ATTR_MAPPED_ADDRESS = 0x0001;
const ATTR_XOR_MAPPED_ADDRESS = 0x0020;
const ATTR_SOFTWARE = 0x8022;

/**
 * Lightweight RFC 5389 / RFC 3489 UDP STUN Server for TR-069 Annex G NAT traversal.
 * Allows CGNAT / NAT-bound ONTs to discover their public UDPConnectionRequestAddress
 * so the ACS can wake them up on demand without waiting for Periodic Inform.
 */
export class StunServerService {
  private static socket: dgram.Socket | null = null;
  private static listeningPort: number | null = null;

  static start(port: number = parseInt(process.env.STUN_PORT || '3478', 10) || 3478): void {
    if (this.socket) return;

    const sock = dgram.createSocket('udp4');

    sock.on('message', (msg, rinfo) => {
      try {
        if (msg.length < 20) return;
        const msgType = msg.readUInt16BE(0);
        if (msgType !== STUN_BINDING_REQUEST) return;

        const magicCookie = msg.readUInt32BE(4);
        const txId = msg.subarray(8, 20);
        const isRfc5389 = magicCookie === STUN_MAGIC_COOKIE;

        const ipOctets = rinfo.address.split('.').map((n) => parseInt(n, 10) & 0xff);
        if (ipOctets.length !== 4 || ipOctets.some((n) => Number.isNaN(n))) return;

        const attrs: Buffer[] = [];

        // 1. MAPPED-ADDRESS (0x0001) — compatible with legacy RFC 3489 ONTs
        const mapped = Buffer.alloc(12);
        mapped.writeUInt16BE(ATTR_MAPPED_ADDRESS, 0);
        mapped.writeUInt16BE(8, 2);
        mapped.writeUInt8(0, 4);
        mapped.writeUInt8(0x01, 5); // IPv4
        mapped.writeUInt16BE(rinfo.port, 6);
        mapped.writeUInt8(ipOctets[0], 8);
        mapped.writeUInt8(ipOctets[1], 9);
        mapped.writeUInt8(ipOctets[2], 10);
        mapped.writeUInt8(ipOctets[3], 11);
        attrs.push(mapped);

        // 2. XOR-MAPPED-ADDRESS (0x0020) — RFC 5389 standard
        if (isRfc5389) {
          const xorPort = rinfo.port ^ (STUN_MAGIC_COOKIE >>> 16);
          const cookieBytes = Buffer.alloc(4);
          cookieBytes.writeUInt32BE(STUN_MAGIC_COOKIE, 0);
          const xorMapped = Buffer.alloc(12);
          xorMapped.writeUInt16BE(ATTR_XOR_MAPPED_ADDRESS, 0);
          xorMapped.writeUInt16BE(8, 2);
          xorMapped.writeUInt8(0, 4);
          xorMapped.writeUInt8(0x01, 5); // IPv4
          xorMapped.writeUInt16BE(xorPort, 6);
          xorMapped.writeUInt8(ipOctets[0] ^ cookieBytes[0], 8);
          xorMapped.writeUInt8(ipOctets[1] ^ cookieBytes[1], 9);
          xorMapped.writeUInt8(ipOctets[2] ^ cookieBytes[2], 10);
          xorMapped.writeUInt8(ipOctets[3] ^ cookieBytes[3], 11);
          attrs.push(xorMapped);
        }

        // 3. SOFTWARE attribute
        const swText = Buffer.from('AI-ISP-ACS-STUN/1.0', 'utf8');
        const swPad = (4 - (swText.length % 4)) % 4;
        const swAttr = Buffer.alloc(4 + swText.length + swPad);
        swAttr.writeUInt16BE(ATTR_SOFTWARE, 0);
        swAttr.writeUInt16BE(swText.length, 2);
        swText.copy(swAttr, 4);
        attrs.push(swAttr);

        const attrPayload = Buffer.concat(attrs);
        const header = Buffer.alloc(20);
        header.writeUInt16BE(STUN_BINDING_RESPONSE, 0);
        header.writeUInt16BE(attrPayload.length, 2);
        header.writeUInt32BE(isRfc5389 ? STUN_MAGIC_COOKIE : magicCookie, 4);
        txId.copy(header, 8);

        const response = Buffer.concat([header, attrPayload]);
        sock.send(response, 0, response.length, rinfo.port, rinfo.address);
      } catch {
        // Ignore malformed UDP packets
      }
    });

    sock.on('error', (err: any) => {
      console.warn(`[STUN Server] UDP port ${port} warning:`, err?.message || err);
    });

    sock.bind(port, '0.0.0.0', () => {
      this.listeningPort = port;
      console.log(`[STUN Server] TR-069 Annex G UDP STUN Engine listening on 0.0.0.0:${port}`);
    });

    this.socket = sock;
  }

  static getStatus() {
    return {
      active: Boolean(this.socket && this.listeningPort),
      port: this.listeningPort || parseInt(process.env.STUN_PORT || '3478', 10) || 3478,
      protocol: 'UDP/RFC5389',
      txSample: crypto.randomBytes(4).toString('hex'),
    };
  }

  static stop(): void {
    if (this.socket) {
      try {
        this.socket.close();
      } catch {}
      this.socket = null;
      this.listeningPort = null;
    }
  }
}
