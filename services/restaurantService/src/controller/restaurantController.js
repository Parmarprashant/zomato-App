const { response } = require('express');
const Restaurant = require('../models/Restaurant');

const createRestaurant = async (req, res)=>{
    try{
        const {name, address} = req.body;
        if(!name || !address){
            res.status(400).json({
                message:"name and address are must"
            })
        }

        const restaurant = Restaurant.insertOne({name, address});

        res.status(201).json({
            message:"restaurant created succesfully"
        })
    }
    catch(error){
        console.log(error);
        res.status(500).json({
            message:"server error"
        })
    }
}


const getRestaurants = async(req, res)=>{
    try{
        const restaurants = await Restaurant.find().sort({createdAt: -1});
        res.status(200).json({restaurants});
    }
    catch(error){
        res.status(500).json({
            message: "server error"
        });
    }

}

const getRestaurantsById = async (req, res)=>{
    try{
        const id = req.params.id;
        console.log(id);
        const restaurantOne = await Restaurant.findById(id);

        if(!restaurantOne){  
            return res.status(404).json({
                message:"there is no restaurant with this id"
            })
        }

        res.status(201).json({restaurantOne});
    }
    catch(error){
        res.status(500).json({
            message:"server error"
        })
    }
}


module.exports = {createRestaurant, getRestaurants, getRestaurantsById};