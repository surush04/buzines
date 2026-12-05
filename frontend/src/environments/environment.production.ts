export const environment = {
  production: true,
  // Same-origin by default (Coolify: nginx proxies /api/ and /socket.io/ to the backend).
  // Render/Netlify/Vercel builds overwrite these via scripts/patch-env.mjs when API_URL is set.
  apiUrl: '/api/v1',
  wsUrl: '/events',
};
