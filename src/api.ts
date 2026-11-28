export class Unauthorized extends Error {}

/** In the public preview nothing is sent to the server, except the sign-in calls. */
let preview = false;
export const setPreview = (on: boolean) => { preview = on; };
export const PREVIEW_HINT = 'Das ist die Vorschau mit Beispieldaten. Erstelle ein Konto, um eigene Daten zu speichern.';

export async function api<T = any>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  if (preview && !path.startsWith('/auth/')) {
    if (path === '/holdings') return {} as T;
    if (path.startsWith('/search')) return [] as T;
    throw new Error(PREVIEW_HINT);
  }
  const res = await fetch('/api' + path, {
    ...init,
    headers: init?.json !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
    credentials: 'same-origin',
  });
  if (res.status === 401 && !path.startsWith('/auth/')) throw new Unauthorized();
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as any).error ?? `Fehler ${res.status}`);
  return data as T;
}
