const express = require('express');
const router = express.Router();
const {createFood, getFood} = require('../controller/foodController');



router.post("/:restaurantid", createFood);
router.post('/:restaurantid', getFood);




module.exports = router;