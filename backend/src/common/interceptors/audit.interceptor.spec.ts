import { CallHandler, ExecutionContext } from '@nestjs/common';
import { firstValueFrom, of } from 'rxjs';

import { PrismaService } from '../../prisma/prisma.service';
import { AuditInterceptor } from './audit.interceptor';

type RequestFixture = Record<string, any>;

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
};

const createDeferred = <T>(): Deferred<T> => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;

  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });

  return { promise, resolve, reject };
};

describe('AuditInterceptor', () => {
  let create: jest.Mock;
  let interceptor: AuditInterceptor;
  let loggerError: jest.SpyInstance;

  const buildRequest = (overrides: RequestFixture = {}): RequestFixture => ({
    method: 'POST',
    route: { path: '/products' },
    params: {},
    user: { userId: 7, email: 'ilef@example.com' },
    body: {},
    headers: {},
    ...overrides,
  });

  const createContext = (request: RequestFixture): ExecutionContext =>
    ({
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    }) as unknown as ExecutionContext;

  const createHandler = (result: unknown = { id: 42 }): CallHandler =>
    ({
      handle: () => of(result),
    }) as unknown as CallHandler;

  const auditData = () => create.mock.calls[0][0].data;

  const run = (request: RequestFixture, result: unknown) =>
    firstValueFrom(
      interceptor.intercept(createContext(request), createHandler(result)),
    );

  beforeEach(() => {
    create = jest.fn().mockResolvedValue({});
    interceptor = new AuditInterceptor({
      auditLog: { create },
    } as unknown as PrismaService);
    loggerError = jest
      .spyOn((interceptor as any).logger, 'error')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('writes the expected audit fields for a successful POST', async () => {
    const response = { id: 42 };

    await expect(run(buildRequest(), response)).resolves.toBe(response);

    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({
      data: {
        action: 'POST',
        entity: '/products',
        entityId: 42,
        userId: 7,
        userEmail: 'ilef@example.com',
      },
    });
  });

  it.each(['PATCH', 'DELETE'])('audits %s requests', async (method) => {
    const response = method === 'DELETE' ? { message: 'deleted' } : { id: 9 };

    await expect(
      run(buildRequest({ method, params: { id: '9' } }), response),
    ).resolves.toBe(response);

    expect(create).toHaveBeenCalledTimes(1);
    expect(auditData()).toEqual({
      action: method,
      entity: '/products',
      entityId: 9,
      userId: 7,
      userEmail: 'ilef@example.com',
    });
  });

  it.each(['GET', 'HEAD', 'OPTIONS'])('excludes %s requests', async (method) => {
    const response = { id: 1 };

    await expect(run(buildRequest({ method }), response)).resolves.toBe(response);

    expect(create).not.toHaveBeenCalled();
    expect(loggerError).not.toHaveBeenCalled();
  });

  it('does not emit the handler response until the audit write resolves', async () => {
    const deferred = createDeferred<unknown>();
    create.mockReturnValue(deferred.promise);

    const response = { id: 11 };
    const emitted = jest.fn();

    const emittedPromise = run(buildRequest(), response).then((value) => {
      emitted(value);
      return value;
    });

    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(create).toHaveBeenCalledTimes(1);
    expect(emitted).not.toHaveBeenCalled();

    deferred.resolve({});

    await expect(emittedPromise).resolves.toBe(response);
    expect(emitted).toHaveBeenCalledWith(response);
  });

  it('logs a rejected audit write and still emits the original response', async () => {
    create.mockRejectedValue(new Error('database unavailable'));
    const response = { id: 12 };

    await expect(run(buildRequest(), response)).resolves.toBe(response);

    expect(loggerError).toHaveBeenCalledTimes(1);
    expect(loggerError).toHaveBeenCalledWith('Audit log persistence failed');
  });

  it.each([
    undefined,
    null,
    0,
    -1,
    Number.NaN,
    'abc',
    '12abc',
    '0',
    {},
  ])('maps invalid userId %p to null', async (userId) => {
    await run(
      buildRequest({ user: { userId, email: 'ilef@example.com' } }),
      { id: 13 },
    );

    expect(create).toHaveBeenCalledTimes(1);
    expect(auditData().userId).toBeNull();
  });

  it('accepts a strictly numeric userId string', async () => {
    await run(
      buildRequest({ user: { userId: '21', email: 'ilef@example.com' } }),
      { id: 14 },
    );

    expect(create).toHaveBeenCalledTimes(1);
    expect(auditData().userId).toBe(21);
  });

  it.each([{}, { id: 'invalid' }, { id: 0 }, { id: -2 }])(
    'uses a numeric params.id when result.id is absent or invalid',
    async (response) => {
      await run(buildRequest({ params: { id: '77' } }), response);

      expect(create).toHaveBeenCalledTimes(1);
      expect(auditData().entityId).toBe(77);
    },
  );

  it.each([
    { response: {}, params: {} },
    { response: {}, params: { id: 'abc' } },
    { response: {}, params: { id: '-1' } },
    { response: {}, params: { id: '1.5' } },
    { response: {}, params: { id: ' 12 ' } },
    {
      response: { id: Number.MAX_SAFE_INTEGER + 1 },
      params: { id: 'abc' },
    },
  ])('maps missing or invalid entity ids to null', async ({ response, params }) => {
    await run(buildRequest({ params }), response);

    expect(create).toHaveBeenCalledTimes(1);
    expect(auditData().entityId).toBeNull();
  });

  it.each([
    { outMovement: { id: 1 }, inMovement: { id: 2 } },
    { message: 'Utilisateur supprimé' },
    { access_token: 'jwt-token' },
  ])('handles %p response shapes without inventing an entity id', async (response) => {
    await run(buildRequest({ params: {} }), response);

    expect(create).toHaveBeenCalledTimes(1);
    expect(auditData()).toEqual({
      action: 'POST',
      entity: '/products',
      entityId: null,
      userId: 7,
      userEmail: 'ilef@example.com',
    });
  });

  it('does not include request bodies, headers, passwords, tokens or authorization data', async () => {
    await run(
      buildRequest({
        body: {
          password: 'super-secret-password',
          token: 'body-token',
        },
        headers: {
          authorization: 'Bearer jwt-secret',
          cookie: 'session=secret',
        },
        user: {
          userId: 7,
          email: 'ilef@example.com',
          passwordHash: 'hash-secret',
        },
      }),
      {
        id: 3,
        password: 'response-secret',
        access_token: 'response-token',
      },
    );

    expect(create).toHaveBeenCalledTimes(1);

    const data = auditData();

    expect(Object.keys(data).sort()).toEqual(
      ['action', 'entity', 'entityId', 'userEmail', 'userId'].sort(),
    );

    const serialized = JSON.stringify(data);

    for (const forbidden of [
      'super-secret-password',
      'body-token',
      'jwt-secret',
      'Bearer',
      'session=secret',
      'hash-secret',
      'response-secret',
      'response-token',
      'authorization',
      'password',
      'token',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });
});
