const amqp = require('amqplib');

let connection;
let channel;

const connectRabbitMQ = async () => {
    try {
        if (channel) {
            return channel;
        }

        connection = await amqp.connect(process.env.RABBITMQ_URL);

        channel = await connection.createConfirmChannel();

        await channel.assertQueue('payment_events', {
            durable: true
        });

        console.log("Payment RabbitMQ connected");

        return channel;
    }
    catch (error) {
        console.log("RabbitMQ connection error: ", error.message);
        throw error;
    }
};

const getChannel = () => channel;

module.exports = { connectRabbitMQ, getChannel };