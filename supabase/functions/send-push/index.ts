import webpush from "npm:web-push@3.6.7";

interface PushPayload {
  kind?: string;
  title?: string;
  body?: string;
  url?: string;
}

interface PushSubscriptionRow {
  endpoint: string;
  p256dh: string;
  auth: string;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  try {
    if (req.method === "OPTIONS") return new Response("ok", { status: 200 });

    const secret = req.headers.get("x-push-secret");
    const expected = Deno.env.get("PUSH_TRIGGER_SECRET");
    if (!expected || secret !== expected) return json({ error: "Unauthorized" }, 401);

    let payload: PushPayload;
    try {
      payload = await req.json();
    } catch {
      return json({ error: "Invalid JSON" }, 400);
    }
    if (!payload.title) return json({ error: "Missing title" }, 400);

    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const publicKey = Deno.env.get("VAPID_PUBLIC_KEY");
    const privateKey = Deno.env.get("VAPID_PRIVATE_KEY");
    if (!url || !serviceKey || !publicKey || !privateKey) {
      return json({ error: "Push is not configured" }, 500);
    }

    const restHeaders = {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
    };

    const listResponse = await fetch(
      `${url}/rest/v1/push_subscriptions?select=endpoint,p256dh,auth`,
      { headers: restHeaders },
    );
    if (!listResponse.ok) {
      return json({ error: `Subscription read failed (${listResponse.status})` }, 500);
    }
    const subscriptions = (await listResponse.json()) as PushSubscriptionRow[];

    webpush.setVapidDetails(
      Deno.env.get("VAPID_SUBJECT") ?? "https://tournament-pro-ten.vercel.app",
      publicKey,
      privateKey,
    );

    const notification = JSON.stringify({
      title: payload.title,
      body: payload.body ?? "",
      url: payload.url ?? "/",
      tag: payload.kind ?? "tournament-pro",
    });

    let delivered = 0;
    let failed = 0;
    const deadEndpoints: string[] = [];

    await Promise.all(
      subscriptions.map(async (subscription) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: subscription.endpoint,
              keys: { p256dh: subscription.p256dh, auth: subscription.auth },
            },
            notification,
          );
          delivered += 1;
        } catch (error) {
          failed += 1;
          const statusCode = (error as { statusCode?: number }).statusCode;
          if (statusCode === 404 || statusCode === 410) deadEndpoints.push(subscription.endpoint);
        }
      }),
    );

    for (const endpoint of deadEndpoints) {
      await fetch(
        `${url}/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`,
        { method: "DELETE", headers: restHeaders },
      );
    }

    return json({
      ok: true,
      kind: payload.kind ?? "notification",
      audience: subscriptions.length,
      delivered,
      failed,
      removed: deadEndpoints.length,
    });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : String(error) }, 500);
  }
});
