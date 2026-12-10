import type { FastifyPluginAsync } from 'fastify';

// Step 1: returns the resolved user so auth can be tested end to end.
// Step 3 expands this into the full profile (GET + PATCH, including phone).
export const meRoutes: FastifyPluginAsync = async (app) => {
  app.get('/me', { onRequest: [app.authenticate] }, async (request) => ({
    user: request.user,
  }));
};
