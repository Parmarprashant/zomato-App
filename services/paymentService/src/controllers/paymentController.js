const { pool } = require('../config/db');
const { publishPaymentEvent } = require('../rabbitmq/publisher');


const createPayment = async (req, res) => {

    const { orderId, paymentMethod, amount } = req.body;
    const userId = req.user.id;

    try {

        const existPayment = await pool.query(`
            SELECT *
            FROM payments
            WHERE order_id = $1 AND user_id = $2
            ORDER BY created_at DESC
            LIMIT 1
        `, [orderId, userId]);

        if (existPayment.rows.length > 0) {
            const payment = existPayment.rows[0];
            console.log(payment);

            if (payment.status === "PENDING") {
                return res.status(409).json({
                    message: "Payment is already pending",
                    payment
                });
            }
            else if (payment.status === "SUCCESS") {
                return res.status(409).json({
                    message: "Payment is already completed"
                });
            }


        }

        const result = await pool.query(`
            INSERT INTO payments
            (order_id, user_id, amount, payment_method, status)
            VALUES ($1, $2, $3, $4, 'PENDING')
            RETURNING *
        `, [orderId, userId, amount, paymentMethod]);


        return res.status(201).json({
            message: "Payment created successfully",
            payment: result.rows[0]
        });

    }
    catch (error) {
        return res.status(500).json({
            message: error.message
        });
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
            FROM payments `);

        if (result.rowCount.length <= 0) {
            return res.status(404).json({
                message: "there is no order"
            })
        }

        res.status(200).json({
            payments: result
        });

    }
    catch (error) {
        res.status(500).json({
            message: error.message
        })
    }
}


const simulatePayment = async (req, res) => {
    const { id } = req.params;
    const { status } = req.body;
    const userId = req.user.id;

    try {
        if (!['SUCCESS', 'FAILED'].includes(status)) {
            return res.status(400).json({
                message: "Status must be SUCCESS or FAILED"
            });
        }

        const result = await pool.query(`
            SELECT * FROM payments
            WHERE id = $1 AND user_id = $2
        `, [id, userId]);

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "Payment not found"
            });
        }

        const payment = result.rows[0];

        if (payment.status !== 'PENDING') {
            return res.status(400).json({
                message: "Payment is already processed"
            });
        }

        const transactionId = `TXN_${Date.now()}`;

        const updatedPayment = await pool.query(`
            UPDATE payments
            SET status = $1,
                transaction_id = $2,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = $3
            RETURNING *
        `, [status, transactionId, id]);

        const finalPayment = updatedPayment.rows[0];

        await publishPaymentEvent({
            paymentId: finalPayment.id,
            orderId: finalPayment.order_id,
            userId: finalPayment.user_id,
            amount: finalPayment.amount,
            transactionId: finalPayment.transaction_id,
            status: finalPayment.status
        });

        return res.status(200).json({
            message: `Payment ${status.toLowerCase()}`,
            payment: finalPayment
        });

    } catch (error) {
        return res.status(500).json({
            message: error.message
        });
    }
};




module.exports = { createPayment, getPayment, paymentHistory, simulatePayment };