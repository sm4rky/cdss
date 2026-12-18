import { isIP } from 'node:net';
export function trustedProxy(value?: string): false | string[] {
  if (!value?.trim()) return false;
  const ranges = value.split(',').map((item) => item.trim());
  for (const range of ranges) {
    const [address, prefix, extra] = range.split('/');
    const version = isIP(address);
    if (
      !version ||
      extra !== undefined ||
      (prefix !== undefined &&
        (!/^\d+$/.test(prefix) ||
          Number(prefix) <= 0 ||
          Number(prefix) > (version === 4 ? 32 : 128)))
    ) {
      throw new Error(
        'API_TRUSTED_PROXY_CIDRS must contain explicit proxy IP addresses or nonzero CIDR ranges',
      );
    }
  }
  return ranges;
}
