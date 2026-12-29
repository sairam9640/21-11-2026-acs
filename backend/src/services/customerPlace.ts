import { Types } from 'mongoose';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';

const SHORT = new Set(['maps.app.goo.gl', 'goo.gl', 'g.co']);
const isGoogle = (host: string) => SHORT.has(host) || /^(?:www\.|maps\.)?google\.(?:com|co\.in)$/.test(host);

const read = (text: string): { lat: number; lng: number } | null => {
  const number = '(-?\\d{1,3}(?:\\.\\d+)?)';
  const decoded = text.replace(/%2C/gi, ',').replace(/\+/g, ' ');
  // The pin itself (!3d..!4d..) is better than the middle of the screen (@..)
  for (const pattern of [`!3d${number}!4d${number}`, `[?&](?:q|query|ll|destination)=(?:loc:)?\\s*${number},\\s*${number}`, `/(?:search|place|dir)/[^@]*?${number},\\s*${number}`, `@${number},${number}`, `^\\s*${number}\\s*,\\s*${number}\\s*$`]) {
    const m = decoded.match(new RegExp(pattern));
    if (!m) continue;
    const [lat, lng] = [Number(m[1]), Number(m[2])];
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat || lng)) return { lat, lng };
  }
  return null;
};

/** Understands "17.38, 78.48" and links shared from Google Maps, the short ones as well. */
export async function placeFrom(text: string, get: typeof fetch = fetch): Promise<{ lat: number; lng: number } | null> {
  const found = read(text);
  if (found) return found;
  let link = text.match(/https?:\/\/\S+/)?.[0];
  for (let hop = 0; link && hop < 5; hop++) {
    let url: URL;
    try {
      url = new URL(link);
    } catch {
      return null;
    }
    // Only Google itself is ever asked, whatever the link leads to
    if (url.protocol !== 'https:' || !isGoogle(url.hostname)) return null;
    const here = read(url.href);
    if (here) return here;
    const answer = await get(url, { redirect: 'manual', signal: AbortSignal.timeout(6000) }).catch(() => null);
    const next = answer?.headers.get('location');
    link = next ? new URL(next, url).href : undefined;
  }
  return null;
}

/** One place for the house: the customer record and the router on the map always get the same one. */
export async function savePlace(tenantId: Types.ObjectId, customerId: string, place: { lat: number; lng: number }) {
  const customer = await Customer.findOneAndUpdate({ _id: customerId, tenantId }, { $set: { 'address.coordinates': place } }, { new: true }).select('fullName accountNumber assignedDeviceId address');
  if (!customer) return null;
  await Device.updateMany({ tenantId, $or: [{ customerId: customer._id }, ...(customer.assignedDeviceId ? [{ _id: customer.assignedDeviceId }] : [])] }, { $set: { gpsLocation: place } });
  return customer;
}
