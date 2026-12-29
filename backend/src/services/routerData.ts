import { SupportedParameterCache } from '../models/SupportedParameterCache.js';
import { isSecretName } from '../utils/fieldSecrets.js';

const PERSONAL = /(?:username|userid|ssid|hostname|phonenumber|subscriber|loid|latitude|longitude)$/i;
const MAC = /\b([0-9a-f]{2}[:-][0-9a-f]{2}[:-][0-9a-f]{2})(?:[:-][0-9a-f]{2}){3}\b/gi;

/** Shows whether something is filled in without showing what it is. */
const safe = (path: string, value: unknown): unknown => {
  const last = path.split('.').pop() || '';
  const text = typeof value === 'object' && value !== null ? JSON.stringify(value) : value;
  if (text === '' || text === null || text === undefined) return '';
  if (isSecretName(last) || /key$|pass|secret|pin$|psk/i.test(last)) return /^\*+$/.test(String(text)) ? '****' : '(hidden)';
  if (PERSONAL.test(last)) return `(filled, ${String(text).length} letters)`;
  return typeof text === 'string' ? text.replace(MAC, '$1:xx:xx:xx') : text;
};

/**
 * Everything one router says about itself, for finding out why a setting of some model is not understood.
 * Made at the moment it is asked for; nothing is stored.
 */
export async function routerData(device: any) {
  const raw: Record<string, unknown> = device.rawParameters || {};
  const known: any[] = await SupportedParameterCache.find({ vendor: device.manufacturer, modelName: device.modelName })
    .select('parameterPath status writable lastErrorCode').sort({ parameterPath: 1 }).limit(20_000).lean();
  const refused = known.filter((k) => k.status === 'UNSUPPORTED').map((k) => ({ name: k.parameterPath, fault: k.lastErrorCode }));
  return {
    made: new Date().toISOString(),
    router: { maker: device.manufacturer, model: device.modelName, hardware: device.hardwareVersion, firmware: device.softwareVersion, protocol: device.protocol, lastReport: device.lastInform },
    values: Object.fromEntries(Object.keys(raw).sort().map((k) => [k, safe(k, raw[k])])),
    changeable: known.filter((k) => k.writable && k.status !== 'UNSUPPORTED').map((k) => k.parameterPath),
    namesWithoutValue: known.filter((k) => k.status !== 'UNSUPPORTED' && !(k.parameterPath in raw) && !k.parameterPath.endsWith('.')).map((k) => k.parameterPath),
    refused,
  };
}
