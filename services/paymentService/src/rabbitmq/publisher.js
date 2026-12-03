const { connectRabbitMQ,  } = require('./connection');

const publishPaymentEvent = async (paymentData) => {
    try {
        const channel = await connectRabbitMQ();

        const event = {
            event: paymentData.status === 'SUCCESS' ? 'payment.success' : 'payment.failed',
            data: paymentData,
            createdAt: new Date().toString()
        };

        channel.sendToQueue(
            'payment_events',
            Buffer.from(JSON.stringify(event)),
            { persistent: true }
        );

        await channel.waitForConfirms();
        console.log("Payment Event Published:", event.event);

        return event;
    }
    catch (error) {
        console.log("Payment Event Error:", error.message);
        throw error;
    }
};

module.exports = { publishPaymentEvent, };