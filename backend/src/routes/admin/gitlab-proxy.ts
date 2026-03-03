import type { FastifyInstance } from 'fastify';
import { GitLabClient, GitLabApiError } from '../../gitlab/client.js';

interface GitLabProject {
  id: number;
  name: string;
  path: string;
  namespace: { full_path: string };
  [key: string]: unknown;
}

interface GitLabSchedule {
  id: number;
  description: string;
  ref: string;
  active: boolean;
  [key: string]: unknown;
}

interface GitLabJob {
  id: number;
  name: string;
  status: string;
  ref: string;
  created_at: string;
  [key: string]: unknown;
}

interface GitLabBranch {
  name: string;
  default: boolean;
  [key: string]: unknown;
}

interface GitLabTag {
  name: string;
  [key: string]: unknown;
}

export async function gitlabProxyRoutes(
  fastify: FastifyInstance,
  opts: { gitLabClient: GitLabClient }
): Promise<void> {
  const { gitLabClient } = opts;

  // GET /api/admin/gitlab/projects?search=foo
  fastify.get<{ Querystring: { search?: string } }>('/projects', async (request, reply) => {
    try {
      const search = request.query.search ?? '';
      const projects = await gitLabClient.get<GitLabProject[]>(
        `/projects?search=${encodeURIComponent(search)}&per_page=20&order_by=name`
      );

      const simplified = projects.map((p) => ({
        id: p.id,
        name: p.name,
        path: p.path,
        namespace_full_path: p.namespace?.full_path,
      }));

      return reply.send(simplified);
    } catch (err) {
      if (err instanceof GitLabApiError) {
        return reply.status(err.status).send({ error: err.message });
      }
      return reply.status(502).send({ error: 'Failed to reach GitLab' });
    }
  });

  // GET /api/admin/gitlab/projects/:id/schedules
  fastify.get<{ Params: { id: string } }>('/projects/:id/schedules', async (request, reply) => {
    try {
      const schedules = await gitLabClient.get<GitLabSchedule[]>(
        `/projects/${request.params.id}/pipeline_schedules`
      );

      const simplified = schedules.map((s) => ({
        id: s.id,
        description: s.description,
        ref: s.ref,
        active: s.active,
      }));

      return reply.send(simplified);
    } catch (err) {
      if (err instanceof GitLabApiError) {
        return reply.status(err.status).send({ error: err.message });
      }
      return reply.status(502).send({ error: 'Failed to reach GitLab' });
    }
  });

  // GET /api/admin/gitlab/projects/:id/jobs
  fastify.get<{ Params: { id: string } }>('/projects/:id/jobs', async (request, reply) => {
    try {
      const jobs = await gitLabClient.get<GitLabJob[]>(
        `/projects/${request.params.id}/jobs?scope=manual&per_page=50`
      );

      // Deduplicate by job name — keep latest per name (jobs array is newest-first from GitLab)
      const seen = new Set<string>();
      const deduped = jobs
        .filter((j) => {
          if (seen.has(j.name)) return false;
          seen.add(j.name);
          return true;
        })
        .map((j) => ({
          id: j.id,
          name: j.name,
          status: j.status,
          ref: j.ref,
        }));

      return reply.send(deduped);
    } catch (err) {
      if (err instanceof GitLabApiError) {
        return reply.status(err.status).send({ error: err.message });
      }
      return reply.status(502).send({ error: 'Failed to reach GitLab' });
    }
  });

  // GET /api/admin/gitlab/projects/:id/refs
  fastify.get<{ Params: { id: string }; Querystring: { search?: string } }>(
    '/projects/:id/refs',
    async (request, reply) => {
      const { id } = request.params;
      const search = request.query.search ?? '';

      const [branchesResult, tagsResult] = await Promise.allSettled([
        gitLabClient.get<GitLabBranch[]>(
          `/projects/${id}/repository/branches?search=${encodeURIComponent(search)}&per_page=20`
        ),
        gitLabClient.get<GitLabTag[]>(
          `/projects/${id}/repository/tags?search=${encodeURIComponent(search)}&per_page=10`
        ),
      ]);

      // If both failed, return an error
      if (branchesResult.status === 'rejected' && tagsResult.status === 'rejected') {
        const err = branchesResult.reason as unknown;
        if (err instanceof GitLabApiError) {
          return reply.status(err.status).send({ error: err.message });
        }
        return reply.status(502).send({ error: 'Failed to reach GitLab' });
      }

      const branches =
        branchesResult.status === 'fulfilled'
          ? branchesResult.value.map((b) => ({ name: b.name, type: 'branch' as const, default: b.default }))
          : [];

      const tags =
        tagsResult.status === 'fulfilled'
          ? tagsResult.value.map((t) => ({ name: t.name, type: 'tag' as const, default: false }))
          : [];

      return reply.send([...branches, ...tags]);
    }
  );
}
