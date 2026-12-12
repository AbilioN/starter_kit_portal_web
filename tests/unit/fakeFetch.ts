import type { FetchFn } from '~/infrastructure/http/request';

export interface Call {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

export type Responder = (call: Call) => { status: number; body?: unknown } | Promise<{ status: number; body?: unknown }>;

/** A fetch that records every call and answers from `respond`. */
export const fakeFetch = (respond: Responder): { fetch: FetchFn; calls: Call[] } => {
  const calls: Call[] = [];
  const fetchFn: FetchFn = async (input, init) => {
    const call: Call = {
      method: String(init?.method ?? 'GET'),
      url: String(input),
      headers: { ...(init?.headers as Record<string, string> | undefined) },
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(call);
    const answer = await respond(call);
    const text = answer.body === undefined ? '' : JSON.stringify(answer.body);
    return new Response(answer.status === 204 ? null : text, {
      status: answer.status,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  return { fetch: fetchFn, calls };
};
