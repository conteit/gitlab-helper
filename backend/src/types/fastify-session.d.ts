// Fastify session type extension for @fastify/session
// These types will be active once @fastify/session is registered in server.ts (Plan 02-02)
declare module 'fastify' {
  interface Session {
    user_id: number;
    username: string;
    is_admin: boolean;
    auth_source: 'local' | 'ldap';
    must_change_password: boolean;
  }
}
