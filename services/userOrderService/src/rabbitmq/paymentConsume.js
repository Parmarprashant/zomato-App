const { getChannel } = require('./connection');
const { pool } = require('../config/db');

const startPaymentConsumer = async () => {

    const channel = getChannel();

    if (!channel) {
        throw new Error("RabbitMQ channel is not ready");
    }

    await channel.assertQueue('payment_events', {
        durable: true
    });

    channel.consume('payment_events', async (message) => {

        if (!message) return;

        try {
            const event = JSON.parse(message.content.toString());

            if (!['payment.success', 'payment.failed'].includes(event.event)) {
                throw new Error("Invalid payment event");
            }

            const { orderId, status } = event.data;

            let orderStatus;

            if (status === 'SUCCESS') {
                orderStatus = 'CONFIRMED';
            } else if (status === 'FAILED') {
                orderStatus = 'PAYMENT_FAILED';
            } else {
                throw new Error("Invalid payment status");
            }

            const result = await pool.query(`
                UPDATE orders
                SET status = $1
                WHERE id = $2
                RETURNING *
            `, [orderStatus, orderId]);

            if (result.rows.length === 0) {
                throw new Error("Order not found: " + orderId);
            }

            console.log("Order Status Updated:", orderStatus);

            channel.ack(message);

        } catch (error) {
            console.log("Payment Event Error:", error.message);
            channel.nack(message, false, false);
        }
    });

    console.log("User/Order Service listening for payment events");
};

module.exports = startPaymentConsumer;