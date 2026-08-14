# Cozy3fts Luxury Shop

Cozy3fts Luxury Shop is a full-stack e-commerce application designed around Kenya's mobile-money purchasing flow. It combines product discovery, cart and checkout experiences, M-Pesa STK Push payments, inventory updates, order administration, and customer order tracking.

## The problem it solves

Many small retailers can present products online but still complete payments and fulfilment manually through messages. Cozy3fts turns that fragmented process into a traceable order lifecycle: customers place an order, authorize payment on their phone, receive a persistent order number, and track fulfilment without exposing private contact data.

## Core capabilities

- Responsive product catalog, product details, cart, and checkout
- Safaricom Daraja OAuth and M-Pesa STK Push initiation
- Persistent pending-payment orders before the customer authorizes payment
- Callback-driven payment confirmation or cancellation
- Duplicate-callback protection before inventory is decremented
- Protected product administration, image uploads, and display ordering
- Order administration and fulfilment-state management
- Public order tracking that requires both the order number and matching phone number
- Supabase migrations for products, orders, administration, and payment state

## Payment lifecycle

```text
Customer checkout
    |
Create pending order
    |
Request M-Pesa STK Push
    |
Safaricom callback
    |
Confirm payment and update stock
    |
Track fulfilment by order number + phone
```

When Daraja credentials are not configured, the development flow can simulate payment confirmation. Production credentials and service-role access remain server-side in Supabase Edge Function secrets.

## Security and reliability considerations

- Administrative mutations pass through a shared server-side admin guard.
- Payment provider credentials are never bundled into browser code.
- Callback processing checks the existing payment state before decrementing stock.
- Public tracking omits stored phone numbers from its response and returns the same not-found result for mismatched details.
- Input length checks and normalized phone matching reduce accidental disclosure and malformed lookups.

## Technology

- TypeScript, React, and Vite
- Supabase Auth, PostgreSQL, Storage, and Edge Functions
- Safaricom Daraja API and M-Pesa STK Push
- TanStack Query, React Hook Form, and Zod
- Tailwind CSS and Radix UI
- Vitest, Testing Library, and Playwright tooling

## Local development

### Prerequisites

- Node.js 20 or later
- npm
- A Supabase project
- Safaricom Daraja sandbox credentials for real STK Push testing (optional)

### Setup

```bash
git clone https://github.com/Stakmodsco/cozy3fts-luxury-shop.git
cd cozy3fts-luxury-shop
npm install
cp .env.example .env.local
npm run dev
```

Configure browser-safe Supabase variables in `.env.local`. Store the service-role key and Daraja credentials as Supabase Edge Function secrets—not in a committed file.

### Available checks

```bash
npm run lint
npm run test
npm run build
```

## Repository layout

```text
src/components/             Storefront, checkout, administration, and UI components
src/pages/                  Customer and administrative application routes
src/integrations/supabase/  Typed browser client and generated database types
src/test/                   Vitest setup and automated checks
supabase/functions/         Order, payment callback, tracking, and admin endpoints
supabase/migrations/        Versioned database and access-control changes
```

## Deployment notes

- Deploy the Supabase migrations and Edge Functions before publishing the storefront.
- Add all server-side credentials through the Supabase secret manager.
- Set the Daraja callback URL to the deployed `mpesa-callback` Edge Function.
- Exercise successful, cancelled, timed-out, and duplicate callback paths in the sandbox before production use.

## License

Licensed under the [MIT License](LICENSE).
