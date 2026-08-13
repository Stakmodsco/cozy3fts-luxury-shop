import { corsHeaders, json, serviceClient } from "../_shared/admin.ts";

const DARAJA_ENV = Deno.env.get("DARAJA_ENV") ?? "sandbox";
const BASE_URL =
  DARAJA_ENV === "production"
    ? "https://api.safaricom.co.ke"
    : "https://sandbox.safaricom.co.ke";

function darajaConfig() {
  const consumerKey = Deno.env.get("DARAJA_CONSUMER_KEY");
  const consumerSecret = Deno.env.get("DARAJA_CONSUMER_SECRET");
  const shortcode = Deno.env.get("DARAJA_SHORTCODE");
  const passkey = Deno.env.get("DARAJA_PASSKEY");
  if (!consumerKey || !consumerSecret || !shortcode || !passkey) return null;
  return { consumerKey, consumerSecret, shortcode, passkey };
}

function normalizePhone(raw: string) {
  const d = raw.replace(/\D/g, "");
  if (d.startsWith("254")) return d;
  if (d.startsWith("0")) return `254${d.slice(1)}`;
  if (d.length === 9) return `254${d}`;
  return d;
}

function timestamp() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(
    d.getUTCHours()
  )}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
}

async function stkPush(cfg: NonNullable<ReturnType<typeof darajaConfig>>, opts: {
  phone: string;
  amount: number;
  orderNumber: string;
}) {
  const tokenRes = await fetch(`${BASE_URL}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${btoa(`${cfg.consumerKey}:${cfg.consumerSecret}`)}` },
  });
  const tokenJson = await tokenRes.json();
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error("Could not authenticate with M-Pesa");
  }

  const ts = timestamp();
  const password = btoa(`${cfg.shortcode}${cfg.passkey}${ts}`);

  const res = await fetch(`${BASE_URL}/mpesa/stkpush/v1/processrequest`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${tokenJson.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      BusinessShortCode: cfg.shortcode,
      Password: password,
      Timestamp: ts,
      TransactionType: "CustomerPayBillOnline",
      Amount: Math.max(1, Math.round(opts.amount)),
      PartyA: opts.phone,
      PartyB: cfg.shortcode,
      PhoneNumber: opts.phone,
      CallBackURL: `${Deno.env.get("SUPABASE_URL")}/functions/v1/mpesa-callback`,
      AccountReference: opts.orderNumber,
      TransactionDesc: `Payment for ${opts.orderNumber}`,
    }),
  });
  const data = await res.json();
  if (!res.ok || data.ResponseCode !== "0") {
    throw new Error(data.errorMessage || data.ResponseDescription || "M-Pesa request failed");
  }
  return data.CheckoutRequestID as string;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const supabase = serviceClient();
    const body = await req.json();
    const {
      customerName,
      customerEmail,
      customerPhone,
      deliveryAddress,
      city,
      items,
      subtotal,
      deliveryFee,
      total,
      mpesaPhone,
    } = body;

    if (
      !customerName || !customerEmail || !customerPhone || !deliveryAddress ||
      !city || !Array.isArray(items) || items.length === 0 || !mpesaPhone
    ) {
      return json({ error: "Missing required fields" }, 400);
    }

    const { data: seqData, error: seqError } = await supabase.rpc("nextval_order_number");
    const orderNumber = seqError
      ? `CZ-${Date.now().toString(36).toUpperCase()}`
      : `CZ-${String(seqData).padStart(8, "0")}`;

    const { data: order, error: insertError } = await supabase
      .from("orders")
      .insert({
        order_number: orderNumber,
        customer_name: customerName,
        customer_email: customerEmail,
        customer_phone: customerPhone,
        delivery_address: deliveryAddress,
        city,
        items,
        subtotal,
        delivery_fee: deliveryFee,
        total,
        mpesa_phone: mpesaPhone,
        payment_status: "pending",
        order_status: "processing",
      })
      .select()
      .single();

    if (insertError || !order) {
      console.error("Insert error:", insertError);
      return json({ error: "Failed to create order" }, 500);
    }

    const cfg = darajaConfig();

    if (cfg) {
      try {
        const checkoutId = await stkPush(cfg, {
          phone: normalizePhone(String(mpesaPhone)),
          amount: Number(total),
          orderNumber,
        });
        await supabase
          .from("orders")
          .update({ mpesa_checkout_request_id: checkoutId })
          .eq("id", order.id);
        return json({
          order: { ...order, mpesa_checkout_request_id: checkoutId },
          paymentPending: true,
          message: "Enter your M-Pesa PIN on your phone to complete payment.",
        });
      } catch (err) {
        console.error("STK push failed:", err);
        await supabase
          .from("orders")
          .update({ payment_status: "failed" })
          .eq("id", order.id);
        return json({ error: (err as Error).message, orderNumber }, 502);
      }
    }

    // No M-Pesa credentials configured yet — simulate confirmation so the flow stays usable.
    await supabase
      .from("orders")
      .update({
        payment_status: "confirmed",
        mpesa_receipt: `SIM${Date.now().toString(36).toUpperCase()}`,
      })
      .eq("id", order.id);
    await supabase.rpc("decrement_stock", { _items: items });

    const { data: finalOrder } = await supabase
      .from("orders")
      .select()
      .eq("id", order.id)
      .single();

    return json({ order: finalOrder, paymentPending: false, simulated: true });
  } catch (err) {
    console.error("Error:", err);
    return json({ error: "Internal server error" }, 500);
  }
});
