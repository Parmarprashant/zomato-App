const mongoose = require('mongoose');
require("dotenv").config();


function connectDb(){
const db = mongoose.connection;
mongoose.connect(process.env.MONGO_URI);

// console.log(process.env.MONGO_URI);

db.on("connected", ()=>{
    console.log("[mongodb]:- is connected");
})
db.on("disconnected", ()=>{
    console.log("[mongodb]:- is disconnected");
})
db.on("error", (error)=>{
    console.log(`Error :- ${error}`);
})
}

module.exports = connectDb;
  