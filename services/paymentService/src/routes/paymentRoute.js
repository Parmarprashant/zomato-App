const express = require('express');
const {createPayment, getPayment, paymentHistory, simulatePayment } = require('../controllers/paymentController');
const auth = require('../middleware/auth')
const router = express.Router();

router.use(auth);

router.post('/', createPayment);
router.get('/my-payments', paymentHistory);
router.get('/:id', getPayment);
router.post('/:id/simulate', simulatePayment);


module.exports = router;
