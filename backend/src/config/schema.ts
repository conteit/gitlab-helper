import { z } from 'zod';

const ldapSchema = z.object({
  enabled: z.boolean().default(false),
  url: z.string().optional(),
  bind_dn: z.string().optional(),
  bind_password: z.string().optional(),
  search_base: z.string().optional(),
  search_filter: z.string().optional(),
});

export const appConfigSchema = z.object({
  app: z.object({
    base_url: z.string().url('app.base_url must be a valid URL'),
    log_level: z
      .enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal'])
      .default('info'),
  }),
  admin: z.object({
    username: z.string().min(1, 'admin.username must not be empty'),
  }),
  ldap: ldapSchema.default({ enabled: false }),
  self_registration: z
    .object({
      enabled: z.boolean().default(true),
    })
    .default({ enabled: true }),
});

export type AppConfig = z.infer<typeof appConfigSchema>;
