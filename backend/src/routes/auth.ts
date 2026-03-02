import crypto from 'crypto';
import type { FastifyInstance, FastifyPluginOptions } from 'fastify';
import { eq } from 'drizzle-orm';
import type { AppConfig } from '../config/schema.js';
import type { AuthService } from '../auth/service.js';
import type { LdapService } from '../auth/ldap.js';
import type { SqliteSessionStore } from '../auth/session-store.js';
import { db } from '../db/index.js';
import { users, auditLog } from '../db/schema.js';
import { requireAuth } from '../middleware/require-auth.js';

interface AuthRoutesOptions extends FastifyPluginOptions {
  config: AppConfig;
  authService: AuthService;
  ldapService: LdapService;
  sessionStore: SqliteSessionStore;
}

export async function authRoutes(
  fastify: FastifyInstance,
  options: AuthRoutesOptions
): Promise<void> {
  const { config, authService, ldapService, sessionStore } = options;

  /**
   * GET /api/auth/me — returns current user info or 401
   */
  fastify.get('/api/auth/me', async (request, reply) => {
    if (!request.session.user_id) {
      return reply.status(401).send({ error: 'Unauthorized' });
    }

    const user = db
      .select({
        id: users.id,
        username: users.username,
        display_name: users.display_name,
        is_admin: users.is_admin,
        auth_source: users.auth_source,
        must_change_password: users.must_change_password,
      })
      .from(users)
      .where(eq(users.id, request.session.user_id))
      .get();

    if (!user) {
      // Session references a deleted user — destroy session
      await request.session.destroy();
      return reply.status(401).send({ error: 'Unauthorized' });
    }

    return reply.send({
      user_id: user.id,
      username: user.username,
      display_name: user.display_name,
      is_admin: Boolean(user.is_admin),
      auth_source: user.auth_source,
      must_change_password: Boolean(user.must_change_password),
    });
  });

  /**
   * POST /api/auth/config — public info for login page
   */
  fastify.post('/api/auth/config', async (_request, reply) => {
    return reply.send({
      self_registration_enabled: config.self_registration.enabled,
      ldap_enabled: config.ldap.enabled,
    });
  });

  /**
   * POST /api/auth/login — local auth with optional LDAP fallback
   */
  fastify.post('/api/auth/login', async (request, reply) => {
    const body = request.body as { username?: unknown; password?: unknown };

    if (typeof body.username !== 'string' || typeof body.password !== 'string') {
      return reply.status(400).send({ error: 'username and password are required' });
    }

    const username = body.username.toLowerCase().trim();
    const password = body.password;

    if (!username || !password) {
      return reply.status(401).send({ error: 'Invalid username or password' });
    }

    let authenticatedUser: typeof users.$inferSelect | null = null;

    // Step 1: Try local auth — find user with auth_source='local'
    const localUser = db
      .select()
      .from(users)
      .where(eq(users.username, username))
      .get();

    if (localUser && localUser.auth_source === 'local') {
      if (!localUser.is_active) {
        return reply.status(401).send({ error: 'Invalid username or password' });
      }
      const valid = await authService.verifyPassword(localUser.password_hash, password);
      if (valid) {
        authenticatedUser = localUser;
      }
    }

    // Step 2: If local auth failed and LDAP is enabled, try LDAP
    if (!authenticatedUser && config.ldap.enabled) {
      const ldapResult = await ldapService.authenticate(username, password);

      if (ldapResult) {
        // LDAP success — normalize username from LDAP
        const ldapUsername = ldapResult.username.toLowerCase();

        // Check if local account already exists for this LDAP user
        let ldapUser = db
          .select()
          .from(users)
          .where(eq(users.username, ldapUsername))
          .get();

        if (!ldapUser) {
          // First LDAP login — auto-create local account
          db.insert(users).values({
            username: ldapUsername,
            display_name: ldapResult.displayName,
            password_hash: 'LDAP_NO_PASSWORD',
            auth_source: 'ldap',
            is_admin: 0,
            must_change_password: 0,
          }).run();

          ldapUser = db
            .select()
            .from(users)
            .where(eq(users.username, ldapUsername))
            .get();

          // Log first LDAP login audit event
          if (ldapUser) {
            db.insert(auditLog).values({
              user_id: ldapUser.id,
              action: 'user.ldap_first_login',
              detail: JSON.stringify({ username: ldapUsername }),
            }).run();
          }
        }

        // Reject login if the local account for this LDAP user is deactivated
        if (ldapUser && !ldapUser.is_active) {
          return reply.status(401).send({ error: 'Invalid username or password' });
        }

        authenticatedUser = ldapUser ?? null;
      }
    }

    if (!authenticatedUser) {
      // Log failed login attempt (no password logged)
      db.insert(auditLog).values({
        user_id: null,
        action: 'user.login_failed',
        detail: JSON.stringify({ username }),
      }).run();

      return reply.status(401).send({ error: 'Invalid username or password' });
    }

    // Set session fields
    request.session.user_id = authenticatedUser.id;
    request.session.username = authenticatedUser.username;
    request.session.is_admin = Boolean(authenticatedUser.is_admin);
    request.session.auth_source = authenticatedUser.auth_source as 'local' | 'ldap';
    request.session.must_change_password = Boolean(authenticatedUser.must_change_password);
    await request.session.save();

    // Log successful login
    db.insert(auditLog).values({
      user_id: authenticatedUser.id,
      action: 'user.login',
      detail: JSON.stringify({ username: authenticatedUser.username, auth_source: authenticatedUser.auth_source }),
    }).run();

    return reply.send({
      user_id: authenticatedUser.id,
      username: authenticatedUser.username,
      display_name: authenticatedUser.display_name,
      is_admin: Boolean(authenticatedUser.is_admin),
      auth_source: authenticatedUser.auth_source,
      must_change_password: Boolean(authenticatedUser.must_change_password),
    });
  });

  /**
   * POST /api/auth/logout — destroy session (auth required)
   */
  fastify.post(
    '/api/auth/logout',
    { preHandler: requireAuth },
    async (request, reply) => {
      await request.session.destroy();
      return reply.send({ ok: true });
    }
  );

  /**
   * POST /api/auth/register — self-registration (when enabled)
   */
  fastify.post('/api/auth/register', async (request, reply) => {
    if (!config.self_registration.enabled) {
      return reply.status(403).send({ error: 'Registration disabled' });
    }

    const body = request.body as { username?: unknown; password?: unknown; display_name?: unknown };

    if (typeof body.username !== 'string' || typeof body.password !== 'string') {
      return reply.status(400).send({ error: 'username and password are required' });
    }

    const username = body.username.toLowerCase().trim();
    const password = body.password;
    const displayName = typeof body.display_name === 'string' ? body.display_name.trim() || null : null;

    // Validate username: alphanumeric + dots + hyphens, min 3 chars
    if (!/^[a-z0-9][a-z0-9.\-]{2,}$/.test(username)) {
      return reply.status(400).send({
        error: 'Username must be at least 3 characters and contain only letters, numbers, dots, and hyphens',
      });
    }

    // Validate password against policy
    const policyCheck = authService.validatePasswordPolicy(password, config.password_policy);
    if (!policyCheck.valid) {
      return reply.status(400).send({ error: policyCheck.reason });
    }

    const passwordHash = await authService.hashPassword(password);

    try {
      db.insert(users).values({
        username,
        display_name: displayName,
        password_hash: passwordHash,
        auth_source: 'local',
        is_admin: 0,
        must_change_password: 0,
      }).run();
    } catch (err) {
      // Check for unique constraint violation
      if (err instanceof Error && err.message.includes('UNIQUE constraint failed')) {
        return reply.status(409).send({ error: 'Username already taken' });
      }
      throw err;
    }

    const newUser = db
      .select()
      .from(users)
      .where(eq(users.username, username))
      .get();

    if (!newUser) {
      throw new Error('Failed to retrieve newly registered user');
    }

    // Log audit event
    db.insert(auditLog).values({
      user_id: newUser.id,
      action: 'user.register',
      detail: JSON.stringify({ username }),
    }).run();

    // Auto-login
    request.session.user_id = newUser.id;
    request.session.username = newUser.username;
    request.session.is_admin = Boolean(newUser.is_admin);
    request.session.auth_source = newUser.auth_source as 'local' | 'ldap';
    request.session.must_change_password = Boolean(newUser.must_change_password);
    await request.session.save();

    return reply.status(201).send({
      user_id: newUser.id,
      username: newUser.username,
      display_name: newUser.display_name,
      is_admin: Boolean(newUser.is_admin),
      auth_source: newUser.auth_source,
      must_change_password: Boolean(newUser.must_change_password),
    });
  });

  /**
   * POST /api/auth/change-password — update password (auth required, local users only)
   */
  fastify.post(
    '/api/auth/change-password',
    { preHandler: requireAuth },
    async (request, reply) => {
      // LDAP users cannot change password
      if (request.session.auth_source === 'ldap') {
        return reply.status(403).send({
          error: 'LDAP users cannot change password in this application',
        });
      }

      const body = request.body as {
        current_password?: unknown;
        new_password?: unknown;
      };

      if (
        typeof body.current_password !== 'string' ||
        typeof body.new_password !== 'string'
      ) {
        return reply
          .status(400)
          .send({ error: 'current_password and new_password are required' });
      }

      const user = db
        .select()
        .from(users)
        .where(eq(users.id, request.session.user_id))
        .get();

      if (!user) {
        return reply.status(401).send({ error: 'Unauthorized' });
      }

      // Verify current password
      const valid = await authService.verifyPassword(
        user.password_hash,
        body.current_password
      );
      if (!valid) {
        return reply.status(401).send({ error: 'Current password is incorrect' });
      }

      // Validate new password against policy
      const policyCheck = authService.validatePasswordPolicy(
        body.new_password,
        config.password_policy
      );
      if (!policyCheck.valid) {
        return reply.status(400).send({ error: policyCheck.reason });
      }

      const newHash = await authService.hashPassword(body.new_password);

      db.update(users)
        .set({
          password_hash: newHash,
          must_change_password: 0,
          updated_at: new Date().toISOString(),
        })
        .where(eq(users.id, user.id))
        .run();

      // Update session
      request.session.must_change_password = false;
      await request.session.save();

      // Log audit
      db.insert(auditLog).values({
        user_id: user.id,
        action: 'user.password_changed',
        detail: JSON.stringify({ username: user.username }),
      }).run();

      return reply.send({ ok: true });
    }
  );

  /**
   * PATCH /api/auth/profile — update current user's own profile (display_name)
   */
  fastify.patch(
    '/api/auth/profile',
    { preHandler: requireAuth },
    async (request, reply) => {
      const body = request.body as { display_name?: unknown };

      // Validate: display_name must be a string or null/undefined
      if (body.display_name !== undefined && body.display_name !== null && typeof body.display_name !== 'string') {
        return reply.status(400).send({ error: 'display_name must be a string or null' });
      }

      const displayName = typeof body.display_name === 'string'
        ? body.display_name.trim() || null
        : null;

      const [updated] = await db
        .update(users)
        .set({
          display_name: displayName,
          updated_at: new Date().toISOString(),
        })
        .where(eq(users.id, request.session.user_id))
        .returning({
          id: users.id,
          username: users.username,
          display_name: users.display_name,
          is_admin: users.is_admin,
          auth_source: users.auth_source,
          must_change_password: users.must_change_password,
        });

      if (!updated) {
        return reply.status(401).send({ error: 'Unauthorized' });
      }

      // Log audit event
      db.insert(auditLog).values({
        user_id: updated.id,
        action: 'user.profile_updated',
        detail: JSON.stringify({ username: updated.username, display_name: displayName }),
      }).run();

      return reply.send({
        user_id: updated.id,
        username: updated.username,
        display_name: updated.display_name,
        is_admin: Boolean(updated.is_admin),
        auth_source: updated.auth_source,
        must_change_password: Boolean(updated.must_change_password),
      });
    }
  );

  /**
   * POST /api/auth/reset-password/:id — admin reset another user's password
   */
  fastify.post(
    '/api/auth/reset-password/:id',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!request.session.is_admin) {
        return reply.status(403).send({ error: 'Forbidden' });
      }

      const params = request.params as { id?: string };
      const targetId = parseInt(params.id ?? '', 10);

      if (isNaN(targetId)) {
        return reply.status(400).send({ error: 'Invalid user id' });
      }

      const body = request.body as { mode?: unknown; password?: unknown };

      if (body.mode !== 'random' && body.mode !== 'manual') {
        return reply
          .status(400)
          .send({ error: 'mode must be "random" or "manual"' });
      }

      const targetUser = db
        .select()
        .from(users)
        .where(eq(users.id, targetId))
        .get();

      if (!targetUser) {
        return reply.status(404).send({ error: 'User not found' });
      }

      if (targetUser.auth_source === 'ldap') {
        return reply
          .status(400)
          .send({ error: 'Cannot reset password for LDAP users' });
      }

      let newPassword: string;

      if (body.mode === 'random') {
        newPassword = crypto.randomBytes(16).toString('hex');
      } else {
        // Manual mode — validate provided password
        if (typeof body.password !== 'string' || !body.password) {
          return reply.status(400).send({ error: 'password is required for manual mode' });
        }
        const policyCheck = authService.validatePasswordPolicy(
          body.password,
          config.password_policy
        );
        if (!policyCheck.valid) {
          return reply.status(400).send({ error: policyCheck.reason });
        }
        newPassword = body.password;
      }

      const newHash = await authService.hashPassword(newPassword);

      db.update(users)
        .set({
          password_hash: newHash,
          must_change_password: 1,
          updated_at: new Date().toISOString(),
        })
        .where(eq(users.id, targetUser.id))
        .run();

      // Invalidate all sessions for the target user
      sessionStore.destroyByUserId(targetUser.id);

      // Log audit
      db.insert(auditLog).values({
        user_id: request.session.user_id,
        action: 'admin.password_reset',
        detail: JSON.stringify({ target_username: targetUser.username }),
      }).run();

      if (body.mode === 'random') {
        return reply.send({ ok: true, temporary_password: newPassword });
      }

      return reply.send({ ok: true });
    }
  );
}
