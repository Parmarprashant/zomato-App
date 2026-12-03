
require('dotenv').config();
const cors = require('cors');
const express = require('express');
const app = express();
const {connectRabbitMQ} = require('./rabbitmq/connection')
app.use(cors());
const paymentRoute = require('./routes/paymentRoute')
const { razorpayWebhook } = require('./controllers/paymentController');


const { connectDB } = require('./config/db');

app.post('/api/payment/webhook', express.raw({ type: 'application/json' }), razorpayWebhook);
app.use(express.json());

app.use('/api/payment',paymentRoute);

const startServer = async () => {
    try {
        if (!process.env.RAZORPAY_WEBHOOK_SECRET) {
            throw new Error('RAZORPAY_WEBHOOK_SECRET must be configured');
        }

        await connectDB();
        await connectRabbitMQ();
        

        app.listen(process.env.PORT, () => {
            console.log(`Payment service server is running on port ${process.env.PORT}`);
        });

    } catch (error) {
        console.log("Server startup failed:", error.message);
        process.exit(1);
    }
};

startServer();
