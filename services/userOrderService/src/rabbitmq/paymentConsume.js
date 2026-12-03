const { getChannel, PAYMENT_QUEUE } = require('./connection');
const { pool } = require('../config/db');
const publishOrderEvent = require('./publisher');

const startPaymentConsumer = async () => {

    const channel = getChannel();

    if (!channel) {
        throw new Error("RabbitMQ channel is not ready");
    }

    await channel.assertQueue(PAYMENT_QUEUE, {
        durable: true
    });

    channel.consume(PAYMENT_QUEUE, async (message) => {

        if (!message) return;

        try {
            const event = JSON.parse(message.content.toString());

            if (!['payment.success', 'payment.failed'].includes(event.event)) {
                throw new Error("Invalid payment event");
            }

            const { orderId, status } = event.data;

            if (
                (event.event === 'payment.success' && status !== 'SUCCESS') ||
                (event.event === 'payment.failed' && status !== 'FAILED')
            ) {
                throw new Error("Payment event and status mismatch");
            }

            const orderStatus =
                status === 'SUCCESS' ? 'CONFIRMED' : 'PAYMENT_FAILED';

            const result = await pool.query(`
                UPDATE orders
                SET status = $1
                WHERE id = $2
                AND status = 'PAYMENT_PENDING'
                RETURNING *
            `, [orderStatus, orderId]);

            if (result.rows.length === 0) {
                console.log("Order already processed or not found:", orderId);
                channel.ack(message);
                return;
            }

            const order = result.rows[0];

            console.log("Order Status Updated:", orderStatus);

            // Send order to restaurant only after successful UPI payment
            if (status === 'SUCCESS') {

                await publishOrderEvent({
                    type: "order.created",
                    orderId: order.id,
                    userId: order.user_id,
                    restaurantId: order.restaurant_id,
                    items: order.items,
                    totalAmount: order.total_amount,
                    deliveryAddress: order.delivery_address
                });

                console.log("UPI order sent to restaurant");
            }

            channel.ack(message);

        } catch (error) {
            console.log("Payment Event Error:", error.message);
            channel.nack(message, false, false);
        }
    });

    console.log("User/Order Service listening for payment events");
};

module.exports = startPaymentConsumer;
