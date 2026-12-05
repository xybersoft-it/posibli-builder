import os from 'node:os';
import QRCode from 'qrcode';

export interface LanAddress {
  /** e.g. 192.168.1.20 */
  address: string;
  /** Adapter name, e.g. "Wi-Fi" */
  interfaceName: string;
  /** e.g. http://192.168.1.20:5080 */
  url: string;
  /** Virtual adapters (VPN, Hyper-V, VirtualBox, Docker...) are listed last: other devices can rarely reach them. */
  likelyVirtual: boolean;
}

export interface HostInfo {
  port: number;
  /** Always http://127.0.0.1:<port>: what the window on this PC uses. */
  localUrl: string;
  addresses: LanAddress[];
  /** The address to show first / encode in the QR code, or null when the PC has no network. */
  primaryUrl: string | null;
  /** PNG data URL of the QR code for primaryUrl, or null. */
  qrDataUrl: string | null;
}

type Interfaces = ReturnType<typeof os.networkInterfaces>;

const VIRTUAL_NAME = /virtual|vethernet|vmware|vbox|virtualbox|hyper-v|docker|wsl|vpn|tap|tun|loopback|bluetooth|tailscale|zerotier|hamachi/i;

const isLinkLocal = (ip: string) => ip.startsWith('169.254.');

function isPrivateRange(ip: string): boolean {
  if (ip.startsWith('192.168.') || ip.startsWith('10.')) return true;
  const m = /^172\.(\d+)\./.exec(ip);
  return !!m && Number(m[1]) >= 16 && Number(m[1]) <= 31;
}

/** IPv4 LAN addresses other devices could use, best candidate first. Pure: the interface table is injectable. */
export function listLanAddresses(port: number, interfaces: Interfaces = os.networkInterfaces()): LanAddress[] {
  const found: LanAddress[] = [];
  for (const [name, entries] of Object.entries(interfaces)) {
    for (const entry of entries ?? []) {
      // Node 18.0-18.3 reports family as a number; later versions as a string.
      const isV4 = entry.family === 'IPv4' || (entry.family as unknown) === 4;
      if (!isV4 || entry.internal || isLinkLocal(entry.address)) continue;
      found.push({
        address: entry.address,
        interfaceName: name,
        url: `http://${entry.address}:${port}`,
        likelyVirtual: VIRTUAL_NAME.test(name),
      });
    }
  }
  const rank = (a: LanAddress) => (a.likelyVirtual ? 2 : 0) + (isPrivateRange(a.address) ? 0 : 1);
  return found.sort((a, b) => rank(a) - rank(b) || a.address.localeCompare(b.address));
}

export function qrDataUrl(text: string): Promise<string> {
  return QRCode.toDataURL(text, { margin: 1, width: 256, errorCorrectionLevel: 'M' });
}

export async function getHostInfo(port: number, interfaces?: Interfaces): Promise<HostInfo> {
  const addresses = listLanAddresses(port, interfaces);
  const primaryUrl = addresses[0]?.url ?? null;
  return {
    port,
    localUrl: `http://127.0.0.1:${port}`,
    addresses,
    primaryUrl,
    qrDataUrl: primaryUrl ? await qrDataUrl(primaryUrl) : null,
  };
}
