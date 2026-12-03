# Food Delivery Microservices

A small food-delivery backend organized as an API gateway and three independently run Node.js/Express services. The services use separate data stores where appropriate and RabbitMQ for asynchronous events.

## Architecture

```text
Client
  |
  v
API Gateway (:4000 by default)
  |-- authentication and orders --> User/Order Service --> PostgreSQL
  |-- restaurants and food -------> Restaurant Service --> MongoDB
  `-- payments -------------------> Payment Service --> PostgreSQL

RabbitMQ carries order events to the restaurant service and payment events back to the user/order service.
```

- **API gateway** (`api-gateway/`): exposes a health endpoint and proxies requests to the services using URLs from the local environment.
- **User/order service** (`services/userOrderService/`): registers and authenticates users, creates and tracks orders, and consumes payment events to update order status. User passwords are hashed with bcrypt; protected routes use JWT bearer tokens.
- **Restaurant service** (`services/restaurantService/`): manages restaurant and food records in MongoDB and consumes order events.
- **Payment service** (`services/paymentService/`): creates and retrieves payment records in PostgreSQL, supports a simulated payment result, and publishes payment events.

The PostgreSQL services create their tables during startup. The restaurant service uses Mongoose models for restaurants and food.

## Requirements

- Node.js and npm
- PostgreSQL
- MongoDB
- RabbitMQ

There is no root-level package manifest or process orchestrator. Install dependencies and start each service separately. Configure the databases and broker before starting the services.

## Local configuration

Each application loads environment variables with `dotenv`. Create a local `.env` file in the relevant application directory; never put real credentials, tokens, connection strings, or private keys in source control. The repository `.gitignore` excludes `.env` files by default.

Variable names read by the current code:

| Application | Variables |
| --- | --- |
| API gateway | `PORT`, `USER_ORDER_SERVICE_URL`, `RESTAURANT_SERVICE_URL`, `PAYMENT_SERVICE_URL` |
| User/order service | `PORT`, `DB_USER`, `DB_HOST`, `DB_NAME`, `DB_PASSWORD`, `DB_PORT`, `JWT_SECRET`, `RABBITMQ_URL` |
| Restaurant service | `PORT`, `MONGO_URI`, `RABBITMQ_URI` |
| Payment service | `PORT`, `DB_USER`, `DB_HOST`, `DB_NAME`, `DB_PASSWORD`, `DB_PORT`, `JWT_SECRET`, `RABBITMQ_URI` |

Use your own local values for these variables. No secret values are included in this documentation.

## Install and run

Run these commands in separate terminals, from the repository root. Start the supporting database and RabbitMQ services first. Install dependencies once in each application directory.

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

The gateway defaults to port `4000`; service ports are configured independently with `PORT`.

## API overview

The gateway health check is `GET /health`. Its public route prefixes are `/api/auth`, `/api/orders`, `/api/restaurants`, and `/api/payment`. It rewrites those paths to the service route prefixes where needed.

The services currently register these route prefixes when called directly:

| Service | Routes |
| --- | --- |
| User/order | `POST /api/auth/register`, `POST /api/auth/login`; authenticated order routes under `/api/order`: `POST /`, `GET /my-orders`, `GET /:id`, `PATCH /:id/cancel` |
| Restaurant | `GET` and `POST /api/restaurant`, `GET /api/restaurant/:id`; food routes under `/api/food/:restaurantid` |
| Payment | Authenticated routes under `/api/payment`: `POST /`, `GET /my-payments`, `GET /:id`, `POST /:id/simulate` |

The user/order and payment routes require `Authorization: Bearer <token>` where noted. Registration and login are under `/api/auth` on the user/order service.

### COD and UPI order flow

Create an order through the gateway with a bearer token. The request must include a `paymentMethod` of `COD` or `UPI`:

```json
{
  "restaurantId": "<restaurant-id>",
  "items": [{ "name": "Example meal", "quantity": 1, "price": 12.5 }],
  "totalAmount": 12.5,
  "deliveryAddress": "10 Example Street",
  "paymentMethod": "COD"
}
```

- **COD:** `POST /api/orders` creates the order as `PLACED` and publishes `order.created` to RabbitMQ immediately. The Restaurant Service consumes the event.
- **UPI:** `POST /api/orders` creates the order as `PAYMENT_PENDING` and does not publish `order.created`. Use the returned order ID to create a pending payment with authenticated `POST /api/payment` and `{ "orderId": "<order-id>", "paymentMethod": "UPI", "amount": 12.5 }`.
- To exercise the payment simulator, call authenticated `POST /api/payment/:paymentId/simulate` with `{ "status": "SUCCESS" }` or `{ "status": "FAILED" }`.
- On UPI success, the Payment Service publishes `payment.success`. The User/Order Service changes the order to `CONFIRMED`, then publishes `order.created` for the Restaurant Service.
- On UPI failure, the Payment Service publishes `payment.failed`. The User/Order Service changes the order to `PAYMENT_FAILED`; it does not publish `order.created`.

Payment processing is asynchronous. After simulation, read the order again to observe the final status. The Restaurant Service currently logs and acknowledges order events; it does not persist orders in MongoDB.

## Current implementation notes

- The gateway maps public `/api/orders` to user/order `/api/order`, and public `/api/restaurants` to restaurant `/api/restaurant`. It restores mounted prefixes for auth and payment as well.
- Both food handlers are currently registered as `POST /api/food/:restaurantid`; there is not currently a `GET` route for listing food in the route file.
- All three services currently read `RABBITMQ_URL` from their environment files.
- The package manifests do not define a root-level start command or a complete test suite. The gateway package scripts point to `src/server.js`, but the current gateway entry point is `server.js`; the commands above use the existing entry points directly.

## Repository layout

```text
api-gateway/
  server.js
  package.json
services/
  userOrderService/src/
    config/       PostgreSQL connection and schema setup
    controller/   authentication and order handlers
    middleware/   JWT authentication
    rabbitmq/     order publishing and payment consumption
    routes/       authentication and order routes
  restaurantService/src/
    config/       MongoDB connection
    controller/   restaurant and food handlers
    models/       Restaurant and Food schemas
    rabbitmq/     order event consumption
    routes/       restaurant and food routes
  paymentService/src/
    config/       PostgreSQL connection and schema setup
    controllers/  payment handlers
    middleware/   JWT authentication
    rabbitmq/     payment event publishing
    routes/       payment routes
```
