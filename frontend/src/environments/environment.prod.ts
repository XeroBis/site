export const environment = {
  production: true,
  apiUrl: '/api',
  // Shared login service (see pokemon_cards/documentation/decisions.md's
  // "Authentication" entry) — its /api/auth/refresh and /logout are called
  // cross-origin with credentials, and its /login page is where an
  // unauthenticated user is redirected.
  authServiceUrl: 'https://auth.alanbignon.com',
  csrfCookieName: 'csrf_token',
};
