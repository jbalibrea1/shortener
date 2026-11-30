import ipaddr from 'ipaddr.js';

type ParsedAddress = ipaddr.IPv4 | ipaddr.IPv6;

export interface IpRangeList {
  readonly size: number;
  contains(address: string): boolean;
}

// Rejects inet_aton shapes (`172.17.0`, `0x0a.0.0.1`) so typos or forged hops never become IPs.
function isCanonicalIp(raw: string): boolean {
  return raw.includes(':') ? ipaddr.IPv6.isValid(raw) : ipaddr.IPv4.isValidFourPartDecimal(raw);
}

// Unwraps IPv4-mapped IPv6: dual-stack sockets report IPv4 peers as `::ffff:10.0.0.1`.
export function parseIp(address: string): ParsedAddress | null {
  const raw = address.startsWith('[') && address.endsWith(']') ? address.slice(1, -1) : address;
  if (!isCanonicalIp(raw)) return null;
  return ipaddr.process(raw);
}

export function normalizeIp(address: string): string | null {
  return parseIp(address)?.toString() ?? null;
}

function parseRange(entry: string): [ParsedAddress, number] | null {
  if (entry.includes('/')) {
    const slash = entry.indexOf('/');
    if (!isCanonicalIp(entry.slice(0, slash))) return null;
    try {
      const [address, bits] = ipaddr.parseCIDR(entry);
      // ::ffff:10.0.0.0/104 is the same range as 10.0.0.0/8; peers are compared unwrapped.
      if (address instanceof ipaddr.IPv6 && address.isIPv4MappedAddress()) {
        return [address.toIPv4Address(), Math.max(0, bits - 96)];
      }
      return [address, bits];
    } catch {
      return null;
    }
  }
  const address = parseIp(entry);
  if (!address) return null;
  return [address, address.kind() === 'ipv4' ? 32 : 128];
}

function splitList(raw: string): string[] {
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

export function invalidIpRangeEntries(raw: string): string[] {
  return splitList(raw).filter((entry) => parseRange(entry) === null);
}

export function parseIpRangeList(raw: string): IpRangeList {
  const ranges = splitList(raw).map((entry) => {
    const range = parseRange(entry);
    if (!range) throw new Error(`Invalid IP or CIDR: ${entry}`);
    return range;
  });

  return {
    size: ranges.length,
    contains(address) {
      if (ranges.length === 0) return false;
      const ip = parseIp(address);
      if (!ip) return false;
      // match() throws on mixed families, so compare only ranges of the same kind.
      return ranges.some(([base, bits]) => base.kind() === ip.kind() && ip.match(base, bits));
    },
  };
}
