const express = require("express");

const {createRestaurant, getRestaurants, getRestaurantsById} = require('../controller/restaurantController');

const router = express.Router();

router.post("/", createRestaurant);
router.get('/', getRestaurants);
router.get('/:id', getRestaurantsById);

module.exports =
  router;