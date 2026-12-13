import { auth } from '../firebase';

export async function secureApiFetch(
  input: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'CoursePace');

  const currentUser = auth.currentUser;
  if (currentUser) {
    try {
      const token = await currentUser.getIdToken();
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
    } catch {
      // Proceed without bearer header if token fetch is temporarily unavailable
    }
  }

  return fetch(input, {
    ...init,
    headers,
    credentials: 'same-origin',
  });
}
