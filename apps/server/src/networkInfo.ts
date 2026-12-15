import os from 'node:os';

export interface LanInterfaceUrl {
  name: string;
  url: string;
}

function scoreInterfacePriority(name: string, address: string): number {
  const lower = name.toLowerCase();
  if (lower.includes('wi-fi') || lower.includes('wifi') || lower.includes('wlan')) return 0;
  if (address.startsWith('192.168.56.') || lower.includes('virtual') || lower.includes('vethernet')) {
    return 9;
  }
  return 1;
}

export function getLanInterfaces(port: number): LanInterfaceUrl[] {
  const interfaces = os.networkInterfaces();
  const entries: Array<LanInterfaceUrl & { priority: number }> = [];

  for (const [name, list] of Object.entries(interfaces)) {
    if (!list) continue;
    for (const info of list) {
      if (info.family === 'IPv4' && !info.internal) {
        entries.push({
          name,
          url: `http://${info.address}:${port}`,
          priority: scoreInterfacePriority(name, info.address),
        });
      }
    }
  }

  entries.sort((a, b) => a.priority - b.priority);
  return entries.map(({ name, url }) => ({ name, url }));
}

export function getLanServerUrls(port: number): string[] {
  return [...new Set(getLanInterfaces(port).map((item) => item.url))];
}
