export class GitLabApiError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'GitLabApiError';
  }
}

export class GitLabGraphQLError extends Error {
  constructor(public readonly errors: Array<{ message: string }>) {
    super(errors.map((e) => e.message).join('; '));
    this.name = 'GitLabGraphQLError';
  }
}

export class GitLabClient {
  private readonly baseUrl: string;
  private readonly token: string;

  constructor(baseUrl: string, token: string) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.token = token;
  }

  async get<T>(path: string): Promise<T> {
    const url = `${this.baseUrl}/api/v4${path}`;
    const response = await fetch(url, {
      headers: {
        'PRIVATE-TOKEN': this.token,
      },
    });

    if (!response.ok) {
      const text = await response.text();
      throw new GitLabApiError(response.status, text);
    }

    return response.json() as Promise<T>;
  }

  async post<T>(path: string, body?: unknown): Promise<T> {
    const url = `${this.baseUrl}/api/v4${path}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'PRIVATE-TOKEN': this.token,
        'Content-Type': 'application/json',
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      const text = await response.text();
      throw new GitLabApiError(response.status, text);
    }

    return response.json() as Promise<T>;
  }

  async put<T>(path: string, body?: unknown): Promise<T> {
    const url = `${this.baseUrl}/api/v4${path}`;
    const response = await fetch(url, {
      method: 'PUT',
      headers: {
        'PRIVATE-TOKEN': this.token,
        'Content-Type': 'application/json',
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      const text = await response.text();
      throw new GitLabApiError(response.status, text);
    }

    return response.json() as Promise<T>;
  }

  async delete(path: string): Promise<void> {
    const url = `${this.baseUrl}/api/v4${path}`;
    const response = await fetch(url, {
      method: 'DELETE',
      headers: {
        'PRIVATE-TOKEN': this.token,
      },
    });

    if (!response.ok) {
      const text = await response.text();
      throw new GitLabApiError(response.status, text);
    }
  }

  async graphql<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
    const url = `${this.baseUrl}/api/graphql`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'PRIVATE-TOKEN': this.token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query, variables }),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new GitLabApiError(response.status, text);
    }

    const json = (await response.json()) as { data?: T; errors?: Array<{ message: string }> };

    if (json.errors && json.errors.length > 0) {
      throw new GitLabGraphQLError(json.errors);
    }

    if (json.data === undefined) {
      throw new GitLabApiError(502, 'GraphQL response missing data field');
    }

    return json.data;
  }
}
