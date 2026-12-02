const amqp = require("amqplib");
let channel;

const QUEUE = "order_events";
const PAYMENT_QUEUE = "payments_events"
const connectRabbitMQ = async () => {
    try {
        const connection = await amqp.connect(process.env.RABBITMQ_URL);

        channel = await connection.createChannel();

        await channel.assertQueue(QUEUE, {
            durable: true
        });
        console.log("user order service connected to RabbitMQ");


        await channel.assertQueue(PAYMENT_QUEUE, {
            durable: true
        });

        console.log("payment service connected to RabbitMQ");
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
    QUEUE,
    PAYMENT_QUEUE
}