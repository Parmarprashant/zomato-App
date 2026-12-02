const amqp = require('amqplib');
const { getChannel } = require('../../../restaurantService/src/rabbitmq/connection');

let connection;
let channel;

const connectRabbitMQ = async () => {
    try {
        if (channel) {
            return channel;
        }

        connection = await amqp.connect(process.env.RABBITMQ_URI);

        channel = await connection.createConfrimChannel();

        await channel.assertQueue('payment_events', {
            durable: true
        });
        await channel.assertQueue('payment_events', {
            durable: true
        });

        console.log("Payment RabbitMq connected");

        return channel;
    }
    catch (error) {
        console.log("RabbitMQ connection error: ", error.message);
        throw error;
    }
};

module.exports = { connectRabbitMQ, getChannel };