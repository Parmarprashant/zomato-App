const amqp = require("amqplib");
let channel;

const QUEUE = "order_events";

const connectRabbitMQ = async () => {
    try {
        const connection = await amqp.connect(process.env.RABBITMQ_URI);

        channel = await connection.createChannel();

        await channel.assertQueue(QUEUE, {
            durable: true
        });
        console.log("restaurant service connected to RabbitMQ");
    }
    catch (error) {
        console.log("RabbitMQ connection failed: ", error.message);
        process.exit(1);

    };
}

const getChannel = () => channel;


module.exports = {
    connectRabbitMQ,
    getChannel,
    QUEUE
}