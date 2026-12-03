
require('dotenv').config();
const cors = require('cors');
const express = require('express');
const app = express();
const {connectRabbitMQ} = require('./rabbitmq/connection')
app.use(cors());
const paymentRoute = require('./routes/paymentRoute')


const { connectDB } = require('./config/db');

app.use(express.json());

app.use('/api/payment',paymentRoute);

const startServer = async () => {
    try {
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
