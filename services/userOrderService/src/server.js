require("dotenv").config();
const express = require('express');
const {connectDB} = require('./config/db')
const app = express();
const authRoute = require('./routes/authRooutes');
const orderRoute = require('./routes/orderroutes')
const startPaymentConsumer = require('./rabbitmq/paymentConsume');
const {connectRabbitMQ, getChannel} = require("./rabbitmq/connection");

app.use(express.json());
app.use("/api/auth", authRoute);
app.use('/api/order', orderRoute);


const PORT = process.env.PORT;
const startServer = async () => {
    await connectDB();
    await connectRabbitMQ();
    startPaymentConsumer();
    app.listen(PORT, () => {
        console.log(`server is running on port ${PORT}`);
    })
}

startServer();


