import { auth } from '../lib/firebase';

export async function buildApiHeaders(extra?: HeadersInit): Promise<Headers> {
  const headers = new Headers(extra);
  headers.set('X-Dropship-Client', 'web-spa');

  const user = auth.currentUser;
  if (user && !headers.has('Authorization')) {
    try {
      const idToken = await user.getIdToken();
      if (idToken) {
        headers.set('Authorization', `Bearer ${idToken}`);
      }
    } catch {
      // Fallback gracefully in preview mode if token refresh fails momentarily
    }
  }

  return headers;
}

export async function apiFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const headers = await buildApiHeaders(init.headers);
  return fetch(input, {
    ...init,
    credentials: init.credentials ?? 'include',
    headers,
  });
}
