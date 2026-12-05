import { EscPosBuilder } from './EscPosBuilder';
import type { PrinterConfiguration } from '../shared/schemas';

const CONNECTION_LABEL: Record<string, string> = {
  bluetooth: 'Bluetooth connection OK',
  'usb:serial': 'USB (COM port) connection OK',
  'usb:spooler': 'USB (printer queue) connection OK',
};

/** The settings window's / API's test receipt — names the transport it reached the printer over. */
export function buildTestReceipt(printer: PrinterConfiguration): Buffer {
  const now = new Date();
  const label = printer.type === 'bluetooth' ? CONNECTION_LABEL.bluetooth : CONNECTION_LABEL[`usb:${printer.connection ?? 'serial'}`];
  return new EscPosBuilder({ supportsCut: printer.supportsCut })
    .initialize()
    .alignCenter()
    .bold(true)
    .line('POS HARDWARE BRIDGE')
    .bold(false)
    .feed(1)
    .alignLeft()
    .line(`Printer: ${printer.name}`)
    .line('Paper: 58 mm')
    .feed(1)
    .line(label)
    .line('ESC/POS printing OK')
    .line(printer.cashDrawer ? `Cash drawer: pin ${printer.drawerPin ?? 2}` : 'Cash drawer: not set up')
    .feed(1)
    .line(`Date: ${now.toLocaleDateString()}`)
    .line(`Time: ${now.toLocaleTimeString()}`)
    .feed(1)
    .alignCenter()
    .bold(true)
    .line('TEST SUCCESSFUL')
    .bold(false)
    .feed(3)
    .build();
}
