import { sqliteTable, integer, text, primaryKey } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  username: text('username').unique().notNull(),
  password_hash: text('password_hash').notNull(),
  display_name: text('display_name'),
  is_admin: integer('is_admin').notNull().default(0),
  must_change_password: integer('must_change_password').notNull().default(0),
  auth_source: text('auth_source').notNull().default('local'),
  is_active: integer('is_active').notNull().default(1),
  created_at: text('created_at')
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
  updated_at: text('updated_at')
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
});

export const auditLog = sqliteTable('audit_log', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  occurred_at: text('occurred_at')
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
  user_id: integer('user_id').references(() => users.id),
  action: text('action').notNull(),
  detail: text('detail'),
});

export const actions = sqliteTable('actions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  description: text('description'),
  type: text('type', { enum: ['scheduled_pipeline', 'manual_job'] }).notNull(),
  gitlab_project_id: integer('gitlab_project_id').notNull(),
  gitlab_ref: text('gitlab_ref').notNull().default('main'),
  gitlab_job_name: text('gitlab_job_name'),
  pipeline_schedule_id: integer('pipeline_schedule_id'),
  last_triggered_at: text('last_triggered_at'),
  last_triggered_by: integer('last_triggered_by').references(() => users.id),
  trigger_count: integer('trigger_count').notNull().default(0),
  last_status: text('last_status'),
  is_active: integer('is_active').notNull().default(1),
  category: text('category'),
  gitlab_project_name: text('gitlab_project_name'),
  created_at: text('created_at')
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
  updated_at: text('updated_at')
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
});

export const userActionPermissions = sqliteTable(
  'user_action_permissions',
  {
    user_id: integer('user_id')
      .notNull()
      .references(() => users.id),
    action_id: integer('action_id')
      .notNull()
      .references(() => actions.id),
  },
  (table) => [primaryKey({ columns: [table.user_id, table.action_id] })]
);

export const sessions = sqliteTable('sessions', {
  sid: text('sid').primaryKey(),
  user_id: integer('user_id').references(() => users.id),
  expires: text('expires').notNull(),
  data: text('data').notNull(),
});

export const mrMonitoringSettings = sqliteTable('mr_monitoring_settings', {
  id: integer('id').primaryKey(),
  enabled: integer('enabled').notNull().default(0),
  renovate_bot_usernames: text('renovate_bot_usernames').notNull().default('[]'),
  jira_base_url: text('jira_base_url'),
  default_trigger_action_id: integer('default_trigger_action_id').references(
    () => actions.id
  ),
  trigger_disabled: integer('trigger_disabled').notNull().default(0),
  updated_at: text('updated_at')
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
});

export const mrMonitoredProjects = sqliteTable('mr_monitored_projects', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  gitlab_project_id: integer('gitlab_project_id').notNull().unique(),
  gitlab_project_name: text('gitlab_project_name'),
  dependency_dashboard_iid: integer('dependency_dashboard_iid'),
  trigger_action_id: integer('trigger_action_id').references(() => actions.id),
  trigger_disabled: integer('trigger_disabled').notNull().default(0),
  added_at: text('added_at')
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
});
