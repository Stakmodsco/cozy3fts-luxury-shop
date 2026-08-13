# What remains for a fully functional store

Below is what still stands between the current site and a shop that can take real money and be run day to day. Frontend (catalog, hero, cart, wishlist, pages) is in good shape — the gaps are payments, security and order operations.

## 1. Real M-Pesa payments (biggest blocker)
Today the `create-order` function creates the order and then immediately marks it `confirmed` with a fake receipt (`SIM...`). No money moves.

Needed:
- Daraja credentials stored as backend secrets (consumer key/secret, shortcode, passkey).
- STK push initiation on checkout, with the customer prompted on their phone.
- A public callback endpoint that records the real receipt and sets `payment_status` to confirmed/failed.
- Checkout UI that waits for confirmation ("Check your phone…", success/failure/timeout states).

## 2. Admin security and access
Current state: the admin password is hardcoded in browser code and the product function trusts a password header. Anyone reading the bundle can manage products.

Needed:
- Real login for staff, with roles in a separate roles table.
- The product function verifies the caller's session and admin role instead of a password.
- Remove the password from client code and the `/admin` route becomes role-gated.

## 3. Customer order privacy
Orders are currently readable by anyone via the public API, and the admin tabs read orders/messages directly from the browser — contact messages are locked to server access, so that tab likely shows nothing.

Needed:
- Lock down order reads; serve order tracking through a function that requires order number + phone.
- Serve admin lists (orders, messages, subscribers) through an authenticated admin function.

## 4. Order operations
- Admin ability to change order status (processing → packed → shipped → delivered) and mark messages read.
- Decrement stock when an order is paid, so inventory reflects reality and oversells are prevented.
- Order confirmation email to the customer and a new-order notification to you.

## 5. Verification and launch checks
- Backend is reporting "still starting" right now, so I could not confirm the products table and data are live — first step is to confirm the schema and catalog data are present.
- End-to-end run: browse → add to bag → checkout → pay → track order → see it in admin.
- Publish: title/description/social tags per page, sitemap, robots, then go live on the domain.

## Suggested order of work
1. Confirm backend/schema is healthy and catalog data intact.
2. Staff auth + role-gated admin and secured admin/product functions.
3. Lock down order/message reads; secure order tracking lookup.
4. Real Daraja STK push + callback + checkout states.
5. Order status management, stock decrement, notification emails.
6. Final end-to-end test and publish.

## Technical notes
- New: `user_roles` table + `has_role()` security-definer function; RLS rewritten for `orders`, `contact_messages`, `products`.
- New functions: `mpesa-stk-push`, `mpesa-callback` (public, no JWT), `admin-data` (authenticated); `admin-products` switched from password header to session+role check.
- Secrets needed from you: Daraja consumer key, consumer secret, shortcode, passkey (and Resend key if you want emails).
