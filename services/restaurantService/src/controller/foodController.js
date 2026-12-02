const Restaurant = require('../models/Restaurant');
const Food = require('../models/Food');
const mongoose = require('mongoose');

const createFood = async (req,res)=>{
    try{
     const {restaurantid} = req.params;
     const {name, price} = req.body;

const restaurant = await Restaurant.findById(restaurantid);

console.log("Found restaurant:", restaurant);

     if(!restaurant){
        return res.status(404).json({
            message: "restuarant not found"
        })
     }

     if(!name || price == undefined){
        return res.status(400).json({
            message:"name and price are required"
        });
     }

     const food = await Food.create({
        restaurantId: restaurantid, name, price
     })
     res.status(201).json({
        message:"food created"
     })

    }
    catch(err){
        res.status(500).json({message: err.message});
    }
}

const getFood =async (req,res)=>{
    try{
        const foods = await Food.find({
            restaurantid:req.params.restaurantid
        }).sort({createdAt: -1});

        res.json({foods})
    }
    catch(err){
        res.status(500).json({
            err:err.message
        })
    }
}



module.exports = {createFood, getFood};