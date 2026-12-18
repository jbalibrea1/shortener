/** Keyset position for lists ordered by (created_at desc, id desc). */
export interface LinkCursor {
  createdAt: Date;
  id: string;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeLinkCursor(cursor: LinkCursor): string {
  return Buffer.from(`${cursor.createdAt.getTime()}.${cursor.id}`).toString('base64url');
}

export interface ClicksCursor {
  totalClicks: number;
  id: string;
}

export function encodeClicksCursor(cursor: ClicksCursor): string {
  return Buffer.from(`c.${cursor.totalClicks}.${cursor.id}`).toString('base64url');
}

export function decodeClicksCursor(raw: string): ClicksCursor | null {
  const decoded = Buffer.from(raw, 'base64url').toString('utf8');
  const [prefix, clicks, id, ...rest] = decoded.split('.');
  if (
    rest.length > 0 ||
    prefix !== 'c' ||
    !clicks ||
    !id ||
    !/^\d{1,15}$/.test(clicks) ||
    !UUID_REGEX.test(id)
  ) {
    return null;
  }
  return { totalClicks: Number(clicks), id };
}

/** Null for anything that is not a cursor we issued (the route answers 400). */
export function decodeLinkCursor(raw: string): LinkCursor | null {
  const decoded = Buffer.from(raw, 'base64url').toString('utf8');
  const [ms, id, ...rest] = decoded.split('.');
  if (rest.length > 0 || !ms || !id || !/^\d{1,15}$/.test(ms) || !UUID_REGEX.test(id)) return null;
  return { createdAt: new Date(Number(ms)), id };
}
