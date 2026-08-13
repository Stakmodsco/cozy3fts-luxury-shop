ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS mpesa_checkout_request_id TEXT;

CREATE INDEX IF NOT EXISTS idx_orders_mpesa_checkout_request_id
  ON public.orders (mpesa_checkout_request_id);