import { beforeEach, describe, expect, test, vi } from 'vitest';
import { GitLabApiError, GitLabClient, GitLabGraphQLError } from './client.js';

const BASE_URL = 'https://gitlab.example.com';
const TOKEN = 'test-token';

function makeJsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  } as unknown as Response;
}

function makeErrorResponse(status: number, text = 'error'): Response {
  return {
    ok: false,
    status,
    json: () => Promise.reject(new Error('not json')),
    text: () => Promise.resolve(text),
  } as unknown as Response;
}

describe('GitLabClient.graphql', () => {
  let client: GitLabClient;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    client = new GitLabClient(BASE_URL, TOKEN);
  });

  test('sends POST to /api/graphql with correct headers and body', async () => {
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse({ data: { result: 42 } })
    );

    const query = 'query { test }';
    const variables = { id: 1 };
    await client.graphql<{ result: number }>(query, variables);

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE_URL}/api/graphql`);
    expect(options.method).toBe('POST');
    expect((options.headers as Record<string, string>)['PRIVATE-TOKEN']).toBe(TOKEN);
    expect((options.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(options.body as string)).toEqual({ query, variables });
  });

  test('returns data field on successful response', async () => {
    const expectedData = { projects: [{ id: 1 }] };
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse({ data: expectedData })
    );

    const result = await client.graphql<typeof expectedData>('query { projects }');
    expect(result).toEqual(expectedData);
  });

  test('throws GitLabGraphQLError when response is 200 but body contains errors', async () => {
    const errors = [
      { message: 'Field not found' },
      { message: 'Access denied' },
    ];
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse({ errors, data: null })
    );

    await expect(
      client.graphql('query { bad }')
    ).rejects.toThrow(GitLabGraphQLError);
  });

  test('throws GitLabApiError on non-200 HTTP status (401)', async () => {
    fetchMock.mockResolvedValueOnce(makeErrorResponse(401, 'Unauthorized'));

    await expect(
      client.graphql('query { test }')
    ).rejects.toThrow(GitLabApiError);
  });

  test('throws GitLabApiError on non-200 HTTP status (500)', async () => {
    fetchMock.mockResolvedValueOnce(makeErrorResponse(500, 'Internal Server Error'));

    const err = await client.graphql('query { test }').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GitLabApiError);
    expect((err as GitLabApiError).status).toBe(500);
  });

  test('throws GitLabApiError with status 502 when data field is missing and no errors', async () => {
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse({ someOtherField: true })
    );

    const err = await client.graphql('query { test }').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GitLabApiError);
    expect((err as GitLabApiError).status).toBe(502);
  });
});

describe('GitLabClient.put', () => {
  let client: GitLabClient;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    client = new GitLabClient(BASE_URL, TOKEN);
  });

  test('sends PUT request with correct URL, PRIVATE-TOKEN header, and JSON body', async () => {
    const responseBody = { id: 1, description: 'updated' };
    fetchMock.mockResolvedValueOnce(makeJsonResponse(responseBody));

    const body = { description: 'updated' };
    await client.put('/issues/1', body);

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE_URL}/api/v4/issues/1`);
    expect(options.method).toBe('PUT');
    expect((options.headers as Record<string, string>)['PRIVATE-TOKEN']).toBe(TOKEN);
    expect((options.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(options.body as string)).toEqual(body);
  });

  test('throws GitLabApiError when response.ok is false', async () => {
    fetchMock.mockResolvedValueOnce(makeErrorResponse(422, 'Unprocessable Entity'));

    const err = await client.put('/issues/1', { description: 'bad' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GitLabApiError);
    expect((err as GitLabApiError).status).toBe(422);
  });

  test('works with undefined body (no body key sent in fetch options)', async () => {
    const responseBody = { id: 1 };
    fetchMock.mockResolvedValueOnce(makeJsonResponse(responseBody));

    await client.put('/issues/1');

    expect(fetchMock).toHaveBeenCalledOnce();
    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(options.body).toBeUndefined();
  });

  test('returns parsed JSON response on success', async () => {
    const responseBody = { id: 42, title: 'Updated Issue' };
    fetchMock.mockResolvedValueOnce(makeJsonResponse(responseBody));

    const result = await client.put<typeof responseBody>('/issues/42', { title: 'Updated Issue' });
    expect(result).toEqual(responseBody);
  });
});

describe('GitLabGraphQLError', () => {
  test('message joins error messages with "; "', () => {
    const errors = [{ message: 'First error' }, { message: 'Second error' }];
    const err = new GitLabGraphQLError(errors);
    expect(err.message).toBe('First error; Second error');
  });

  test('errors property contains original error objects', () => {
    const errors = [{ message: 'Some error' }];
    const err = new GitLabGraphQLError(errors);
    expect(err.errors).toEqual(errors);
  });

  test('name is GitLabGraphQLError', () => {
    const err = new GitLabGraphQLError([{ message: 'test' }]);
    expect(err.name).toBe('GitLabGraphQLError');
  });
});
