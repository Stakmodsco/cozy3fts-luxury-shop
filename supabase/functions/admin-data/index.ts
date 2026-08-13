import { corsHeaders, json, requireAdmin } from "../_shared/admin.ts";

const ORDER_STATUSES = ["processing", "packed", "shipped", "delivered", "cancelled"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;
  const supabase = auth.svc;

  try {
    const { action, id, status, read } = (await req.json()) as {
      action: string;
      id?: string;
      status?: string;
      read?: boolean;
    };

    if (action === "list") {
      const [orders, messages, subscribers] = await Promise.all([
        supabase.from("orders").select("*").order("created_at", { ascending: false }).limit(500),
        supabase
          .from("contact_messages")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(500),
        supabase
          .from("newsletter_subscribers")
          .select("*")
          .order("subscribed_at", { ascending: false })
          .limit(1000),
      ]);
      const err = orders.error || messages.error || subscribers.error;
      if (err) return json({ error: err.message }, 500);
      return json({
        orders: orders.data ?? [],
        messages: messages.data ?? [],
        subscribers: subscribers.data ?? [],
      });
    }

    if (action === "update-order-status") {
      if (!id || !status || !ORDER_STATUSES.includes(status))
        return json({ error: "Invalid order status" }, 400);
      const { error } = await supabase
        .from("orders")
        .update({ order_status: status, updated_at: new Date().toISOString() })
        .eq("id", id);
      if (error) return json({ error: error.message }, 500);
      return json({ ok: true });
    }

    if (action === "mark-message") {
      if (!id) return json({ error: "Missing id" }, 400);
      const { error } = await supabase
        .from("contact_messages")
        .update({ read: read ?? true })
        .eq("id", id);
      if (error) return json({ error: error.message }, 500);
      return json({ ok: true });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (err) {
    console.error(err);
    return json({ error: (err as Error).message }, 500);
  }
});
