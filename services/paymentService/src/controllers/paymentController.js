const { pool } = require('../config/db');
const { publishPaymentEvent } = require('../rabbitmq/publisher');
const razorpay = require('../config/razorpay');
const crypto = require('node:crypto');

const orderServiceUrl = process.env.USER_ORDER_SERVICE_URL || 'http://localhost:5001';

const getOwnedOrder = async (req, orderId) => {
    const url = new URL(`/api/order/${encodeURIComponent(orderId)}`, orderServiceUrl);
    let response;

    try {
        response = await fetch(url, {
            headers: {
                Authorization: req.headers.authorization,
                Accept: 'application/json'
            }
        });
    } catch {
        const error = new Error('User/Order Service is unavailable');
        error.status = 502;
        throw error;
    }

    if (response.status === 404) {
        return null;
    }

    if (!response.ok) {
        const error = new Error('Could not validate order with User/Order Service');
        error.status = response.status === 401 ? 401 : 502;
        throw error;
    }

    const payload = await response.json();
    return payload.order;
};

const signaturesMatch = (expected, supplied) => {
    if (typeof supplied !== 'string' || !/^[a-f0-9]{64}$/i.test(supplied)) {
        return false;
    }

    const expectedBuffer = Buffer.from(expected, 'hex');
    const suppliedBuffer = Buffer.from(supplied, 'hex');

    return expectedBuffer.length === suppliedBuffer.length &&
        crypto.timingSafeEqual(expectedBuffer, suppliedBuffer);
};

const publishFinalPayment = async (payment, status, transactionId) => {
    const update = await pool.query(`
        UPDATE payments
        SET status = $1,
            transaction_id = $2,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $3
        AND status = 'PENDING'
        RETURNING *
    `, [status, transactionId, payment.id]);

    let finalPayment = update.rows[0];

    if (!finalPayment) {
        const current = await pool.query(
            'SELECT * FROM payments WHERE id = $1',
            [payment.id]
        );
        finalPayment = current.rows[0];

        if (
            !finalPayment ||
            finalPayment.status !== status ||
            finalPayment.transaction_id !== transactionId
        ) {
            return null;
        }
    }

    await publishPaymentEvent({
        paymentId: finalPayment.id,
        orderId: finalPayment.order_id,
        userId: finalPayment.user_id,
        amount: finalPayment.amount,
        transactionId: finalPayment.transaction_id,
        status
    });

    return finalPayment;
};

const createPayment = async (req, res) => {
    const { orderId, paymentMethod } = req.body;
    const userId = req.user.id;

    try {
        if (!orderId || !paymentMethod) {
            return res.status(400).json({
                message: "orderId and paymentMethod are required"
            });
        }

        if (paymentMethod !== "UPI") {
            return res.status(400).json({
                message: "Razorpay payment is only for UPI orders"
            });
        }

        const order = await getOwnedOrder(req, orderId);

        if (!order) {
            return res.status(404).json({
                message: "Order not found"
            });
        }

        if (order.status !== 'PAYMENT_PENDING') {
            return res.status(409).json({
                message: "Order is not awaiting UPI payment"
            });
        }

        const numericAmount = Number(order.total_amount);

        if (!Number.isFinite(numericAmount) || numericAmount < 1) {
            return res.status(400).json({
                message: "Order total must be at least ₹1"
            });
        }

        const existPayment = await pool.query(`
            SELECT *
            FROM payments
            WHERE order_id = $1 AND user_id = $2
            ORDER BY created_at DESC
            LIMIT 1
        `, [orderId, userId]);

        if (existPayment.rows.length > 0) {
            const payment = existPayment.rows[0];

            if (payment.status === "PENDING") {
                if (
                    !payment.razorpay_order_id ||
                    Number(payment.amount) !== numericAmount
                ) {
                    const razorpayOrder = await razorpay.orders.create({
                        amount: Math.round(numericAmount * 100),
                        currency: "INR",
                        receipt: `zomato_${orderId}_${Date.now()}`
                    });

                    const updated = await pool.query(`
                        UPDATE payments
                        SET amount = $1, razorpay_order_id = $2,
                            updated_at = CURRENT_TIMESTAMP
                        WHERE id = $3 AND status = 'PENDING'
                        RETURNING *
                    `, [numericAmount, razorpayOrder.id, payment.id]);

                    if (updated.rows.length === 0) {
                        return res.status(409).json({
                            message: "Payment changed while creating the Razorpay order"
                        });
                    }

                    return res.status(200).json({
                        message: "Razorpay order created successfully",
                        payment: updated.rows[0],
                        razorpay: {
                            keyId: process.env.RAZORPAY_KEY_ID,
                            orderId: razorpayOrder.id,
                            amount: razorpayOrder.amount,
                            currency: razorpayOrder.currency
                        }
                    });
                }

                return res.status(200).json({
                    message: "Payment is already pending",
                    payment,
                    razorpay: {
                        keyId: process.env.RAZORPAY_KEY_ID,
                        orderId: payment.razorpay_order_id,
                        amount: Math.round(Number(payment.amount) * 100),
                        currency: "INR"
                    }
                });
            }

            if (payment.status === "SUCCESS") {
                return res.status(409).json({
                    message: "Payment is already completed"
                });
            }
        }

        const amountInPaise = Math.round(numericAmount * 100);

        const razorpayOrder = await razorpay.orders.create({
            amount: amountInPaise,
            currency: "INR",
            receipt: `zomato_${orderId}_${Date.now()}`
        });

        const result = await pool.query(`
            INSERT INTO payments
            (order_id, user_id, amount, payment_method,
             status, razorpay_order_id)
            VALUES ($1, $2, $3, $4, 'PENDING', $5)
            RETURNING *
        `, [
            orderId,
            userId,
            numericAmount,
            paymentMethod,
            razorpayOrder.id
        ]);

        return res.status(201).json({
            message: "Razorpay order created successfully",
            payment: result.rows[0],
            razorpay: {
                keyId: process.env.RAZORPAY_KEY_ID,
                orderId: razorpayOrder.id,
                amount: razorpayOrder.amount,
                currency: razorpayOrder.currency
            }
        });

    } catch (error) {
        console.log("Create Payment Error:", error);

        return res.status(error.status || 500).json({
            message: error.message
        });
    }
};



const verifyPayment = async (req, res) => {
    const {
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature
    } = req.body;

    const userId = req.user.id;

    try {
        if (
            !razorpay_order_id ||
            !razorpay_payment_id ||
            !razorpay_signature
        ) {
            return res.status(400).json({
                message: "All Razorpay payment details are required"
            });
        }

        const paymentResult = await pool.query(`
            SELECT *
            FROM payments
            WHERE razorpay_order_id = $1
            AND user_id = $2
        `, [razorpay_order_id, userId]);

        if (paymentResult.rows.length === 0) {
            return res.status(404).json({
                message: "Payment record not found"
            });
        }

        const payment = paymentResult.rows[0];

        if (payment.status !== "PENDING" && payment.status !== "SUCCESS") {
            return res.status(409).json({
                message: "Payment already processed"
            });
        }

        const body = razorpay_order_id + "|" + razorpay_payment_id;

        const expectedSignature = crypto
            .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
            .update(body)
            .digest("hex");

        if (!signaturesMatch(expectedSignature, razorpay_signature)) {
            return res.status(400).json({
                message: "Invalid payment signature"
            });
        }

        const razorpayPayment = await razorpay.payments.fetch(
            razorpay_payment_id
        );

        if (
            razorpayPayment.order_id !== razorpay_order_id ||
            razorpayPayment.status !== "captured" ||
            razorpayPayment.amount !== Math.round(Number(payment.amount) * 100) ||
            razorpayPayment.currency !== "INR"
        ) {
            return res.status(400).json({
                message: "Payment is not captured or payment details do not match"
            });
        }

        const finalPayment = await publishFinalPayment(
            payment,
            'SUCCESS',
            razorpay_payment_id
        );

        if (!finalPayment) {
            return res.status(409).json({
                message: "Payment already processed"
            });
        }

        return res.status(200).json({
            message: "Payment verified successfully",
            payment: finalPayment
        });

    } catch (error) {
        console.log("Payment Verification Error:", error.message);

        return res.status(500).json({
            message: error.message
        });
    }
};




const razorpayWebhook = async (req, res) => {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const signature = req.headers['x-razorpay-signature'];

    if (!webhookSecret) {
        return res.status(503).json({
            message: "Razorpay webhook secret is not configured"
        });
    }

    if (!Buffer.isBuffer(req.body) || typeof signature !== 'string') {
        return res.status(400).json({
            message: "Invalid Razorpay webhook request"
        });
    }

    const expectedSignature = crypto
        .createHmac('sha256', webhookSecret)
        .update(req.body)
        .digest('hex');

    if (!signaturesMatch(expectedSignature, signature)) {
        return res.status(400).json({
            message: "Invalid webhook signature"
        });
    }

    try {
        const event = JSON.parse(req.body.toString('utf8'));
        const entity = event.payload?.payment?.entity;

        if (!['payment.captured', 'payment.failed'].includes(event.event)) {
            return res.status(200).json({ received: true, ignored: true });
        }

        if (!entity?.order_id || !entity?.id || !Number.isInteger(entity.amount)) {
            return res.status(400).json({
                message: "Payment details are missing from webhook"
            });
        }

        const paymentResult = await pool.query(`
            SELECT *
            FROM payments
            WHERE razorpay_order_id = $1
        `, [entity.order_id]);

        if (paymentResult.rows.length === 0) {
            return res.status(200).json({ received: true, ignored: true });
        }

        const payment = paymentResult.rows[0];
        const status = event.event === 'payment.captured' ? 'SUCCESS' : 'FAILED';

        if (
            entity.amount !== Math.round(Number(payment.amount) * 100) ||
            entity.currency !== 'INR' ||
            (status === 'SUCCESS' && entity.status !== 'captured') ||
            (status === 'FAILED' && entity.status !== 'failed')
        ) {
            return res.status(400).json({
                message: "Webhook payment details do not match the stored payment"
            });
        }

        if (payment.status !== 'PENDING') {
            if (payment.status === status && payment.transaction_id === entity.id) {
                await publishPaymentEvent({
                    paymentId: payment.id,
                    orderId: payment.order_id,
                    userId: payment.user_id,
                    amount: payment.amount,
                    transactionId: payment.transaction_id,
                    status
                });
            }

            return res.status(200).json({ received: true });
        }

        const finalPayment = await publishFinalPayment(payment, status, entity.id);

        if (!finalPayment) {
            return res.status(200).json({ received: true, ignored: true });
        }

        return res.status(200).json({ received: true });
    } catch (error) {
        console.error("Razorpay Webhook Error:", error.message);
        return res.status(500).json({ message: "Webhook processing failed" });
    }
};

const getPayment = async (req, res) => {
    const { id } = req.params;
    const userId = req.user.id;
    try {



        const result = await pool.query(`
            SELECT id, order_id, user_id, amount, payment_method, status, transaction_id, created_at, updated_at 
            FROM payments
            WHERE id = $1 AND user_id = $2`,
            [id, userId]);



        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "Payment not found"
            });
        }

        res.status(200).json({
            payment: result.rows[0]
        })

    }
    catch (error) {
        res.status(500).json({
            message: error.message
        })
    }
}


const paymentHistory = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT id, order_id, user_id, amount, payment_method, status, transaction_id, created_at, updated_at
            FROM payments
            WHERE user_id = $1
            ORDER BY created_at DESC
        `, [req.user.id]);

        res.status(200).json({
            payments: result.rows
        });

    }
    catch (error) {
        res.status(500).json({
            message: error.message
        })
    }
}


module.exports = {
    createPayment,
    getPayment,
    paymentHistory,
    verifyPayment,
    razorpayWebhook
};