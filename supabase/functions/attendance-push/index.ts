import push from "npm:web-push@3.6.7";
Deno.serve(async (req) => {
  const token = req.headers.get("x-scheduler");
  if (!token || req.method !== "POST")
    return new Response(null, { status: 403 });
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  async function rpc(op: string, p: unknown = {}) {
    const result = await fetch(
      Deno.env.get("SUPABASE_URL") + "/rest/v1/rpc/inout_dispatch",
      {
        method: "POST",
        headers: {
          apikey: key,
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ token, op, p }),
      },
    );
    if (!result.ok) throw new Error("access");
    return result.json();
  }
  try {
    const batch = await rpc("take");
    if (batch.initialize) {
      await rpc("key", push.generateVAPIDKeys());
      return new Response("ready");
    }
    const done: string[] = [],
      expired: string[] = [];
    await Promise.all(
      batch.jobs.map(
        async (job: {
          id: string;
          sub: object;
          message: string;
          ttl?: number;
        }) => {
          try {
            const { endpoint, headers, body } = push.generateRequestDetails(
              job.sub,
              JSON.stringify({ id: job.id, message: job.message }),
              {
                TTL: job.ttl ?? 300,
                urgency: "high",
                vapidDetails: {
                  subject: "https://inout-gps-poc.vercel.app",
                  ...batch.keys,
                },
              },
            );
            const r = await fetch(endpoint, {
              method: "POST",
              headers,
              body,
              redirect: "error",
              signal: AbortSignal.timeout(8500),
            });
            console.info("attendance-push", { id: job.id, status: r.status });
            if (r.ok) done.push(job.id);
            if ([404, 410].includes(r.status)) expired.push(job.id);
            await r.body?.cancel();
          } catch {
            console.warn("attendance-push", { id: job.id, status: "error" });
          }
        },
      ),
    );
    await rpc("complete", { done, expired });
    return Response.json({ sent: done.length, expired: expired.length });
  } catch {
    return new Response(null, { status: 403 });
  }
});
