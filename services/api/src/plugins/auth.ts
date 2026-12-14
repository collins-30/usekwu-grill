import type { FastifyReply, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import type { Role } from '../auth/roles.js';
import type { AuthIdentity, AuthUser, TokenVerifier, UserResolver } from '../auth/types.js';
import { HttpError } from '../http/errors.js';

export type AuthHook = (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>;

declare module 'fastify' {
  interface FastifyInstance {
    /** onRequest hook: requires a valid Firebase ID token, sets request.identity + request.user */
    authenticate: AuthHook;
  }
  interface FastifyRequest {
    identity: AuthIdentity | null;
    user: AuthUser | null;
  }
}

export interface AuthPluginOptions {
  verifyToken: TokenVerifier;
  resolveUser: UserResolver;
}

const BEARER = /^Bearer\s+(\S+)$/i;

export const authPlugin = fp<AuthPluginOptions>(
  async (app, { verifyToken, resolveUser }) => {
    app.decorateRequest('identity', null);
    app.decorateRequest('user', null);

    app.decorate('authenticate', async (request: FastifyRequest, reply: FastifyReply) => {
      const token = BEARER.exec(request.headers.authorization ?? '')?.[1];
      if (!token) {
        return reply.code(401).send({ error: 'Unauthorized', message: 'Missing bearer token' });
      }

      let identity: AuthIdentity;
      try {
        identity = await verifyToken(token);
      } catch (err) {
        request.log.debug({ err }, 'ID token verification failed');
        return reply.code(401).send({ error: 'Unauthorized', message: 'Invalid or expired token' });
      }

      request.identity = identity;
      request.user = await resolveUser(identity);
    });
  },
  { name: 'auth' },
);

/** The authenticated user inside a handler protected by `app.authenticate`. */
export function currentUser(request: FastifyRequest): AuthUser {
  if (!request.user) throw new HttpError(401, 'Not authenticated');
  return request.user;
}

/**
 * Role guard. Use after `app.authenticate`:
 *   { onRequest: [app.authenticate, requireRole('MANAGER')] }
 */
export function requireRole(...allowed: Role[]): AuthHook {
  if (allowed.length === 0) throw new Error('requireRole() needs at least one role');
  return async (request, reply) => {
    if (!request.user) {
      return reply.code(401).send({ error: 'Unauthorized', message: 'Not authenticated' });
    }
    if (!allowed.includes(request.user.role)) {
      return reply
        .code(403)
        .send({ error: 'Forbidden', message: 'You do not have permission to do this' });
    }
  };
}
