# Plate & Parcel | Food Delivery Backend

![Node.js](https://img.shields.io/badge/Node.js-Express-43853D?logo=node.js&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/Data-PostgreSQL-316192?logo=postgresql&logoColor=white)
![MongoDB](https://img.shields.io/badge/Catalog-MongoDB-47A248?logo=mongodb&logoColor=white)
![RabbitMQ](https://img.shields.io/badge/Events-RabbitMQ-FF6600?logo=rabbitmq&logoColor=white)
![Razorpay](https://img.shields.io/badge/UPI-Razorpay-0C2451)

A modular food-delivery backend built around four small services. Browse restaurants, place COD or UPI orders, and move payment outcomes across service boundaries with RabbitMQ.

```mermaid
flowchart LR
    Client[Client]
    Gateway[API Gateway]
    Users[User and Order Service]
    Catalog[Restaurant Service]
    Payments[Payment Service]
    PgUsers[(PostgreSQL)]
    Mongo[(MongoDB)]
    PgPayments[(PostgreSQL)]
    Broker{{RabbitMQ}}

    Client --> Gateway
    Gateway --> Users
    Gateway --> Catalog
    Gateway --> Payments
    Users --> PgUsers
    Catalog --> Mongo
    Payments --> PgPayments
    Users -- order_events --> Broker
    Broker -- order_events --> Catalog
    Payments -- payment_events --> Broker
    Broker -- payment_events --> Users
```

## The Services

| Service | Owns | Storage / integrations |
| --- | --- | --- |
| `api-gateway` | Public HTTP entry point and path forwarding | Express, `http-proxy-middleware` |
| `userOrderService` | Registration, login, order lifecycle | PostgreSQL, JWT, RabbitMQ |
| `restaurantService` | Restaurant and food catalog | MongoDB, Mongoose, RabbitMQ consumer |
| `paymentService` | UPI payment records and Razorpay verification | PostgreSQL, Razorpay SDK, RabbitMQ |

The services run independently. There is no root package manifest or process manager. PostgreSQL tables are initialized by each service at startup; the payment startup also adds the Razorpay order-ID column to an existing `payments` table.

## Order Lifecycle

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant Gateway
    participant Orders as User/Order Service
    participant Payments as Payment Service
    participant Razorpay
    participant Queue as RabbitMQ
    participant Restaurant as Restaurant Service

    Customer->>Gateway: Create COD order
    Gateway->>Orders: POST /api/order
    Orders->>Queue: order.created
    Queue->>Restaurant: Consume order.created
    Orders-->>Customer: PLACED

    Customer->>Gateway: Create UPI order
    Gateway->>Orders: POST /api/order
    Orders-->>Customer: PAYMENT_PENDING
    Customer->>Gateway: Create payment for order ID
    Gateway->>Payments: POST /api/payment
    Payments->>Orders: Verify ownership, state, and total
    Payments->>Razorpay: Create checkout order
    Payments-->>Customer: Checkout order details
    Customer->>Razorpay: Complete checkout
    Razorpay-->>Customer: Payment ID and signature
    Customer->>Gateway: Verify checkout
    Gateway->>Payments: POST /api/payment/verify
    Payments->>Queue: payment.success
    Queue->>Orders: Consume payment.success
    Orders->>Queue: order.created
    Queue->>Restaurant: Consume order.created
    Orders-->>Customer: CONFIRMED (read order)

    Razorpay-->>Payments: Signed payment.failed webhook
    Payments->>Queue: payment.failed
    Queue->>Orders: Consume payment.failed
    Orders-->>Customer: PAYMENT_FAILED (read order)
```

**COD** is sent to the Restaurant Service as soon as the order is created. **UPI** is held in `PAYMENT_PENDING`; only a verified success marks it `CONFIRMED` and publishes `order.created`. A verified failure marks it `PAYMENT_FAILED` and is not sent to the restaurant.

## Quick Start

### Requirements

- Node.js 18 or newer and npm
- PostgreSQL
- MongoDB
- RabbitMQ
- Razorpay test or live account credentials for real UPI checkout

Create a local `.env` in each service directory. Start PostgreSQL, MongoDB, and RabbitMQ first, then install and run each service in its own terminal from the repository root:

```powershell
cd api-gateway
npm install
node server.js
```

```powershell
cd services/userOrderService
npm install
node src/server.js
```

```powershell
cd services/restaurantService
npm install
node src/server.js
```

```powershell
cd services/paymentService
npm install
node src/server.js
```

The gateway defaults to port `4000`. Each service uses its own `PORT`. Never commit `.env` files, credentials, webhook secrets, or private keys.

### Environment

| App | Variables |
| --- | --- |
| Gateway | `PORT`, `USER_ORDER_SERVICE_URL`, `RESTAURANT_SERVICE_URL`, `PAYMENT_SERVICE_URL` |
| User/Order | `PORT`, `DB_USER`, `DB_HOST`, `DB_NAME`, `DB_PASSWORD`, `DB_PORT`, `JWT_SECRET`, `RABBITMQ_URL` |
| Restaurant | `PORT`, `MONGO_URI`, `RABBITMQ_URL` |
| Payment | `PORT`, `DB_USER`, `DB_HOST`, `DB_NAME`, `DB_PASSWORD`, `DB_PORT`, `JWT_SECRET`, `RABBITMQ_URL`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `USER_ORDER_SERVICE_URL` |

`USER_ORDER_SERVICE_URL` is the base URL reachable from Payment Service; it defaults to `http://localhost:5001` for local development. Configure `RAZORPAY_WEBHOOK_SECRET` to the secret set for the webhook in the Razorpay dashboard. The Payment Service will not start without it.

## API at a Glance

All client requests go through the gateway. Protected endpoints require `Authorization: Bearer <token>`.

| Gateway route | Auth | Purpose |
| --- | :---: | --- |
| `GET /health` | No | Gateway health check |
| `POST /api/auth/register` | No | Register a user |
| `POST /api/auth/login` | No | Get a JWT |
| `POST /api/orders` | Yes | Create COD or UPI order |
| `GET /api/orders/my-orders` | Yes | List the signed-in user's orders |
| `GET /api/orders/:id` | Yes | Read an owned order |
| `PATCH /api/orders/:id/cancel` | Yes | Cancel an order still in `PLACED` |
| `GET` / `POST /api/restaurants` | No | List or create restaurants |
| `GET /api/restaurants/:id` | No | Read one restaurant |
| `POST /api/food/:restaurantId` | No | Add food to a restaurant |
| `POST /api/payment` | Yes | Create/retrieve a Razorpay checkout order for an owned pending UPI order |
| `POST /api/payment/verify` | Yes | Verify checkout signature and captured payment |
| `GET /api/payment/my-payments` | Yes | List the signed-in user's payments |
| `GET /api/payment/:id` | Yes | Read an owned payment |
| `POST /api/payment/webhook` | Razorpay signature | Receive `payment.captured` and `payment.failed` events |

The gateway rewrites plural public order/restaurant paths to the singular prefixes used by those services. The payment webhook route is public at the HTTP-auth layer but rejects requests without a valid Razorpay signature over the raw body.

## Try It

Register and log in to get a token, then create an order. The order total is shown below for illustration; Payment Service ignores any amount supplied in its own request and reads the saved order total.

```http
POST /api/orders
Authorization: Bearer <token>
Content-Type: application/json

{
  "restaurantId": "<restaurant-id>",
  "items": [{ "name": "Example meal", "quantity": 1, "price": 12.50 }],
  "totalAmount": 12.50,
  "deliveryAddress": "10 Example Street",
  "paymentMethod": "UPI"
}
```

The response contains the order ID and `PAYMENT_PENDING` status. Create a Razorpay checkout order using that ID:

```http
POST /api/payment
Authorization: Bearer <token>
Content-Type: application/json

{ "orderId": "<order-id>", "paymentMethod": "UPI" }
```

Initialize Razorpay Checkout from the returned `razorpay.keyId`, `razorpay.orderId`, `razorpay.amount`, and `razorpay.currency`. After checkout, send the returned values to:

```http
POST /api/payment/verify
Authorization: Bearer <token>
Content-Type: application/json

{
  "razorpay_order_id": "<razorpay-order-id>",
  "razorpay_payment_id": "<razorpay-payment-id>",
  "razorpay_signature": "<checkout-signature>"
}
```

In the Razorpay dashboard, configure the webhook URL as `https://<public-host>/api/payment/webhook` and subscribe to `payment.captured` and `payment.failed`. For local development, expose the Payment Service through a secure tunnel and configure the same webhook secret in its `.env`. Order/payment status updates use RabbitMQ; fetch the order again to observe the final state.

## Events and Data

| Queue | Publisher | Consumer | Current behavior |
| --- | --- | --- | --- |
| `order_events` | User/Order Service | Restaurant Service | Restaurant consumer logs and acknowledges events; it does not persist orders in MongoDB. |
| `payment_events` | Payment Service | User/Order Service | Updates a pending order to `CONFIRMED` or `PAYMENT_FAILED`; successful orders are then published to the restaurant queue. |

The User/Order Service owns users and orders in PostgreSQL. The Payment Service owns payment records in a separate PostgreSQL database. The Restaurant Service owns restaurant and food documents in MongoDB. IDs crossing service boundaries are references, not cross-database foreign keys.

## Notes

- Order creation currently accepts `items` and `totalAmount` from the client. Payment Service charges the stored order total, but production deployments should validate item IDs and prices against the restaurant catalog before persisting the order.
- The restaurant food routes currently expose creation only; a working food-list GET route is not implemented.
- There is no root-level start command or complete automated test suite. The gateway manifest references `src/server.js`, while the checked-in entry point is `server.js`; run the commands above directly.

## Project Map

```text
api-gateway/server.js
services/
  userOrderService/src/   Auth, orders, PostgreSQL, RabbitMQ consumers/publishers
  restaurantService/src/  Restaurant and food catalog, MongoDB, order consumer
  paymentService/src/     Razorpay checkout, verification, webhook, PostgreSQL
```
