import { vi } from 'vitest';

export interface QueryResponse<T = unknown> {
  data: T;
  error: { code?: string; message?: string; details?: string; hint?: string } | null;
}

export interface RecordedQueryCall {
  table: string;
  op: 'select' | 'insert' | 'update' | 'upsert' | 'delete';
  payload?: unknown;
  filters: Array<{ method: string; args: unknown[] }>;
}

export function createChainableQuery(
  table: string,
  resolver: (call: RecordedQueryCall) => QueryResponse | Promise<QueryResponse>,
  recordedCalls: RecordedQueryCall[]
) {
  const state: RecordedQueryCall = {
    table,
    op: 'select',
    filters: [],
  };

  let resolvedPromise: Promise<QueryResponse> | null = null;
  const run = () => {
    if (!resolvedPromise) {
      recordedCalls.push({
        ...state,
        filters: [...state.filters],
      });
      resolvedPromise = Promise.resolve(resolver(state));
    }
    return resolvedPromise;
  };

  const builder: Record<string, unknown> = {
    select: (...args: unknown[]) => {
      state.filters.push({ method: 'select', args });
      return builder;
    },
    insert: (payload: unknown) => {
      state.op = 'insert';
      state.payload = payload;
      return builder;
    },
    update: (payload: unknown) => {
      state.op = 'update';
      state.payload = payload;
      return builder;
    },
    upsert: (payload: unknown, opts?: unknown) => {
      state.op = 'upsert';
      state.payload = payload;
      if (opts) state.filters.push({ method: 'upsertOpts', args: [opts] });
      return builder;
    },
    delete: () => {
      state.op = 'delete';
      return builder;
    },
    eq: (...args: unknown[]) => {
      state.filters.push({ method: 'eq', args });
      return builder;
    },
    neq: (...args: unknown[]) => {
      state.filters.push({ method: 'neq', args });
      return builder;
    },
    is: (...args: unknown[]) => {
      state.filters.push({ method: 'is', args });
      return builder;
    },
    in: (...args: unknown[]) => {
      state.filters.push({ method: 'in', args });
      return builder;
    },
    order: (...args: unknown[]) => {
      state.filters.push({ method: 'order', args });
      return builder;
    },
    maybeSingle: () => run(),
    single: () => run(),
    then: (
      onFulfilled?: (v: QueryResponse) => unknown,
      onRejected?: (e: unknown) => unknown
    ) => run().then(onFulfilled, onRejected),
  };

  return builder;
}
