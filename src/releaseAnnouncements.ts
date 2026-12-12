export interface ReleaseAnnouncement {
  version: string;
}

export type ReleaseAnnouncementCatalog<
  T extends ReleaseAnnouncement = ReleaseAnnouncement,
> = Record<string, T>;

/** Return an announcement only for a real upgrade to an exactly catalogued version. */
export function announcementForUpgrade<T extends ReleaseAnnouncement>(
  current: string,
  lastSeen: string | undefined,
  enabled: boolean,
  catalog: ReleaseAnnouncementCatalog<T>,
): T | null {
  if (!enabled || !current || !lastSeen || current === lastSeen) {
    return null;
  }
  const exactVersion = /^\d+\.\d+\.\d+$/;
  if (!exactVersion.test(current) || !exactVersion.test(lastSeen)) return null;
  const currentParts = current.split('.').map(Number);
  const lastParts = lastSeen.split('.').map(Number);
  const changedPart = currentParts.findIndex((value, index) => value !== lastParts[index]);
  if (changedPart < 0 || currentParts[changedPart] <= lastParts[changedPart]) return null;
  return catalog[current] ?? null;
}

/** Select the newest full semantic version available for manual preview. */
export function latestAnnouncementVersion(
  catalog: Record<string, unknown>,
): string | undefined {
  const compareVersions = (left: string, right: string): number => {
    const leftParts = left.split('.').map(Number);
    const rightParts = right.split('.').map(Number);
    const length = Math.max(leftParts.length, rightParts.length);

    for (let index = 0; index < length; index += 1) {
      const difference = (leftParts[index] ?? 0) - (rightParts[index] ?? 0);
      if (difference !== 0) {
        return difference;
      }
    }
    return 0;
  };

  return Object.keys(catalog).sort(compareVersions).pop();
}

/** Fill the release version placeholder in a localized modal title. */
export function formatReleaseAnnouncementModalTitle(
  template: string,
  version: string,
): string {
  return template.replace('{version}', version);
}

/** Normalize bulleted release notes with blank lines between items for VS Code modal detail. */
export function formatReleaseAnnouncementDetail(body: string): string {
  return body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join('\n\n');
}
