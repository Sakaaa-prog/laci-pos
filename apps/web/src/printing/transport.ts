/** Jalur ke printer. Implementasi nyata dipilih dari hasil spike perangkat; kegagalan tidak boleh menghalangi penjualan. */
export interface PrinterTransport {
  print(data: Uint8Array): Promise<void>;
}

/** UUID layanan umum printer thermal BLE (ISSC/Microchip, ESC/POS "ff00/ffe0", Nordic UART). */
const SERVICES = ["000018f0-0000-1000-8000-00805f9b34fb", "0000ff00-0000-1000-8000-00805f9b34fb", "0000ffe0-0000-1000-8000-00805f9b34fb", "49535343-fe7d-4ae5-8fa9-9fafd205e455", "6e400001-b5a3-f393-8d45-b1e0b0c1e4d4"];

interface BtCharacteristic {
  properties: { write: boolean; writeWithoutResponse: boolean };
  writeValueWithResponse?(v: BufferSource): Promise<void>;
  writeValueWithoutResponse?(v: BufferSource): Promise<void>;
  writeValue(v: BufferSource): Promise<void>;
}
interface BtServer {
  getPrimaryServices(): Promise<{ getCharacteristics(): Promise<BtCharacteristic[]> }[]>;
}
interface BtDevice {
  gatt?: { connect(): Promise<BtServer>; connected: boolean };
}

/** Web Bluetooth (BLE). Hanya cocok untuk printer BLE; printer Bluetooth Classic (SPP) membutuhkan cangkang Android (lihat spike). */
export class WebBluetoothTransport implements PrinterTransport {
  private device: BtDevice | null = null;

  async print(data: Uint8Array): Promise<void> {
    const nav = navigator as unknown as { bluetooth?: { requestDevice(o: unknown): Promise<BtDevice> } };
    if (!nav.bluetooth) throw new Error("bluetooth_unsupported");
    this.device ??= await nav.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES });
    const server = await this.device.gatt!.connect();
    let ch: BtCharacteristic | undefined;
    for (const s of await server.getPrimaryServices()) {
      ch = (await s.getCharacteristics()).find((c) => c.properties.write || c.properties.writeWithoutResponse);
      if (ch) break;
    }
    if (!ch) throw new Error("no_writable_characteristic");
    for (let i = 0; i < data.length; i += 100) {
      const chunk = data.slice(i, i + 100);
      if (ch.properties.writeWithoutResponse && ch.writeValueWithoutResponse) await ch.writeValueWithoutResponse(chunk);
      else await ch.writeValue(chunk);
    }
  }
}

/** Transport uji: menampung data yang "dicetak". */
export class FakeTransport implements PrinterTransport {
  readonly jobs: Uint8Array[] = [];
  constructor(private failWith?: Error) {}
  async print(data: Uint8Array): Promise<void> {
    if (this.failWith) throw this.failWith;
    this.jobs.push(data);
  }
}

let current: PrinterTransport | null = null;
export const setPrinter = (t: PrinterTransport | null) => (current = t);

/** Kait uji e2e: `window.__LACI_PRINTER__` bila ada ({fail?: boolean, jobs: number[][]}). Kosong pada produksi. */
export function getPrinter(): PrinterTransport {
  const hook = (globalThis as { __LACI_PRINTER__?: { fail?: boolean; jobs: number[][] } }).__LACI_PRINTER__;
  if (hook) {
    return {
      print: async (d) => {
        if (hook.fail) throw new Error("printer_unavailable");
        hook.jobs.push(Array.from(d));
      },
    };
  }
  return (current ??= new WebBluetoothTransport());
}
