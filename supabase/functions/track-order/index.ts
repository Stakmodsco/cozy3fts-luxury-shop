import { corsHeaders, json, serviceClient } from "../_shared/admin.ts";

/** Public lookup: requires BOTH the order number and the phone used on the order. */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { orderNumber, phone } = (await req.json()) as {
      orderNumber?: string;
      phone?: string;
    };

    if (!orderNumber || !phone || orderNumber.length > 40 || phone.length > 20) {
      return json({ error: "Order number and phone number are required" }, 400);
    }

    const digits = (v: string) => v.replace(/\D/g, "").slice(-9);

    const supabase = serviceClient();
    const { data, error } = await supabase
      .from("orders")
      .select(
        "order_number, customer_name, city, delivery_address, items, subtotal, delivery_fee, total, payment_status, order_status, mpesa_receipt, customer_phone, mpesa_phone, created_at, updated_at"
      )
      .eq("order_number", orderNumber.trim().toUpperCase())
      .maybeSingle();

    if (error) return json({ error: "Lookup failed" }, 500);
    if (!data) return json({ error: "Order not found" }, 404);

    const supplied = digits(phone);
    const matches =
      supplied.length >= 8 &&
      (digits(data.customer_phone) === supplied || digits(data.mpesa_phone) === supplied);
    if (!matches) return json({ error: "Order not found" }, 404);

    const { customer_phone: _cp, mpesa_phone: _mp, ...safe } = data;
    return json({ order: safe });
  } catch (err) {
    console.error(err);
    return json({ error: "Internal server error" }, 500);
  }
});
