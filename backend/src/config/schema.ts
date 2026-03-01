import { z } from 'zod';

const ldapSchema = z.object({
  enabled: z.boolean().default(false),
  url: z.string().optional(),
  bind_dn: z.string().optional(),       // overridden by LDAP_BIND_DN env var
  bind_password: z.string().optional(),  // overridden by LDAP_BIND_PASSWORD env var
  search_base: z.string().optional(),
  search_filter: z.string().optional(),
  username_attribute: z.string().default('sAMAccountName'),
  display_name_attribute: z.string().default('cn'),
});

export const appConfigSchema = z.object({
  app: z.object({
    base_url: z.string().url('app.base_url must be a valid URL'),
    log_level: z
      .enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal'])
      .default('info'),
  }),
  gitlab: z
    .object({
      base_url: z.string().url('gitlab.base_url must be a valid URL'),
      polling_interval_seconds: z.number().min(10).default(30),
    })
    .optional(),
  admin: z.object({
    username: z.string().min(1, 'admin.username must not be empty'),
  }),
  ldap: ldapSchema.default({ enabled: false, username_attribute: 'sAMAccountName', display_name_attribute: 'cn' }),
  self_registration: z
    .object({
      enabled: z.boolean().default(true),
    })
    .default({ enabled: true }),
  session: z
    .object({
      duration_minutes: z.number().min(5).default(120),
    })
    .default({ duration_minutes: 120 }),
  password_policy: z
    .object({
      min_length: z.number().min(8).default(12),
      require_uppercase: z.boolean().default(false),
      require_digit: z.boolean().default(false),
      require_special: z.boolean().default(false),
    })
    .default({ min_length: 12, require_uppercase: false, require_digit: false, require_special: false }),
});

export type AppConfig = z.infer<typeof appConfigSchema>;
