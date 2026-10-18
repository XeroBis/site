export const environment = {
  production: false,
  apiUrl: 'http://localhost:8200',
  // No vps-edge/auth-service in dev — backend runs with REQUIRE_AUTH=false
  // (see backend/auth.py); guards/interceptor still call this URL but it's
  // never reached in dev since checkSession() always succeeds locally.
  authServiceUrl: 'http://localhost:8100',
  csrfCookieName: 'csrf_token',
};
