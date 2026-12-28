import { VendorAdapterService } from './vendorAdapterService.js';

/**
 * Shows which settings the server reads and writes for a make of router. Nothing here is a real
 * router, so nothing is saved and no result claims that a model was tested.
 */
export class DeviceLabService {
  /** What a report from such a router would look like. Not saved and not shown among the routers. */
  static simulateCpeInform({
    manufacturer = 'Huawei',
    modelName = 'HG8145V5',
    serialNumber,
    rxPowerDbm = -21.4,
  }: {
    manufacturer?: string;
    modelName?: string;
    serialNumber: string;
    rxPowerDbm?: number;
  }) {
    const names = VendorAdapterService.getParameterMap(manufacturer);
    return {
      simulated: true,
      saved: false,
      serialNumber,
      manufacturer,
      modelName,
      parametersReported: {
        [names.opticalRxPower]: rxPowerDbm,
        [names.wifi24Ssid]: 'Example_2.4G',
        [names.wifi5gSsid]: 'Example_5G',
        'Device.DeviceInfo.UpTime': 86400,
      } as Record<string, any>,
    };
  }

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
