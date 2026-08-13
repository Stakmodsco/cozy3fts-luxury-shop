import { corsHeaders, json, serviceClient } from "../_shared/admin.ts";

/** Public endpoint called by Safaricom Daraja with the STK push result. */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const payload = await req.json();
    const cb = payload?.Body?.stkCallback;
    if (!cb?.CheckoutRequestID) {
      console.error("Unexpected callback payload", JSON.stringify(payload));
      return json({ ResultCode: 0, ResultDesc: "Ignored" });
    }

    const supabase = serviceClient();
    const { data: order } = await supabase
      .from("orders")
      .select("id, items, payment_status")
      .eq("mpesa_checkout_request_id", cb.CheckoutRequestID)
      .maybeSingle();

    if (!order) {
      console.error("No order for checkout id", cb.CheckoutRequestID);
      return json({ ResultCode: 0, ResultDesc: "Accepted" });
    }

    if (Number(cb.ResultCode) === 0) {
      const meta: Array<{ Name: string; Value?: string | number }> =
        cb.CallbackMetadata?.Item ?? [];
      const receipt = meta.find((m) => m.Name === "MpesaReceiptNumber")?.Value;

      if (order.payment_status !== "confirmed") {
        await supabase
          .from("orders")
          .update({
            payment_status: "confirmed",
            mpesa_receipt: receipt ? String(receipt) : null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", order.id);
        await supabase.rpc("decrement_stock", { _items: order.items });
      }
    } else {
      await supabase
        .from("orders")
        .update({
          payment_status: "failed",
          order_status: "cancelled",
          updated_at: new Date().toISOString(),
        })
        .eq("id", order.id);
    }

    return json({ ResultCode: 0, ResultDesc: "Accepted" });
  } catch (err) {
    console.error("Callback error:", err);
    return json({ ResultCode: 0, ResultDesc: "Accepted" });
  }
});
