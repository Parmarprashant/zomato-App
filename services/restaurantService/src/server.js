require("dotenv").config();
const express = require("express");
const cors = require("cors");
const app = express();
const db = require('./config/db');
const {connectRabbitMQ} = require("./rabbitmq/connection");
const startConsumer = require('./rabbitmq/consumer');

app.use(cors());

app.use(
    express.json()
);







const restaurantRoutes =
    require("./routes/restaurantsRoutes");

const foodRoutes = require('./routes/foodRoutes');

app.get("/health", (req,res)=>{
    res.json("service : restaurant-service")
})


const PORT = process.env.PORT;


app.use('/api/restaurant',restaurantRoutes );
app.use('/api/food', foodRoutes);

async function startServer(){
await db();
await connectRabbitMQ();
startConsumer();

app.listen(PORT, () => {
    console.log(`server is running on the port:- ${PORT}`);
})
}


startServer();