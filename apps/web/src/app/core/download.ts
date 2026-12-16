// SPDX-License-Identifier: AGPL-3.0-only
export function filenameFrom(disposition: string | null, fallback: string): string {
  const encoded = disposition?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded);
    } catch {
      return fallback;
    }
  }
  // Express quotes the name only when it has to.
  return (
    disposition
      ?.match(/filename=(?:"([^"]+)"|([^";\s]+))/i)
      ?.slice(1)
      .find(Boolean) ?? fallback
  );
}

export function saveFile(document: Document, blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
