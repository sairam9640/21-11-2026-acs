import { VendorAdapterService } from './vendorAdapterService.js';

/**
 * Shows which settings the server reads and writes for a make of router. Nothing here is a real
 * router, so nothing is saved and no result claims that a model was tested.
 */
export class DeviceLabService {
  /** The settings known for a make. Whether a model really accepts them shows only on a real router. */
  static vendorProfile(manufacturer: string) {
    const names = VendorAdapterService.getParameterMap(manufacturer);
    return {
      manufacturer,
      status: 'MAPPED_NOT_TESTED',
      settings: names,
      settingsMapped: Object.keys(names).length,
      note: 'These are the setting names the server uses for this make. Test on a real router before a large roll-out.',
    };
  }
}
