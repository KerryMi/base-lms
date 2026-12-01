// Главный маршрутизатор Edge Functions для supabase/edge-runtime (On-Premise)

declare const EdgeRuntime: {
  userWorkers: {
    create(options: {
      servicePath: string;
      memoryLimitMb: number;
      workerTimeoutMs: number;
      noModuleCache: boolean;
      envVars: Array<[string, string]>;
    }): Promise<{ fetch(req: Request): Promise<Response> }>;
  };
};

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

Deno.serve(async (req: Request): Promise<Response> => {
  const url = new URL(req.url);
  const { pathname } = url;

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  if (pathname === '/_internal/health' || pathname === '/health') {
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const segments = pathname.split('/').filter(Boolean);
  const serviceName = segments[0] ?? '';

  if (!serviceName || serviceName === 'main' || !/^[a-z0-9-]+$/i.test(serviceName)) {
    return new Response(JSON.stringify({ ok: false, error: 'Function not found' }), {
      status: 404,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const servicePath = `/home/deno/functions/${serviceName}`;

  try {
    const worker = await EdgeRuntime.userWorkers.create({
      servicePath,
      memoryLimitMb: 150,
      workerTimeoutMs: 5 * 60 * 1000,
      noModuleCache: false,
      envVars: Object.entries(Deno.env.toObject()),
    });

    return await worker.fetch(req);
  } catch (err) {
    console.error(`[edge-runtime:main] Failed to invoke "${serviceName}":`, err);
    return new Response(JSON.stringify({ ok: false, error: 'Edge function execution failed' }), {
      status: 500,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
});
