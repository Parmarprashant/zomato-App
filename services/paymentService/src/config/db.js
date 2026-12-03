
const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
    user: process.env.DB_USER,
    host: process.env.DB_HOST,
    database: process.env.DB_NAME,
    password: process.env.DB_PASSWORD,
    port: process.env.DB_PORT
});

const connectDB = async () => {
    try {
        await pool.query('SELECT NOW()');

        console.log("Payment Database Connected");

        await pool.query(`
            CREATE TABLE IF NOT EXISTS payments (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                order_id VARCHAR(100) NOT NULL,
                user_id VARCHAR(100) NOT NULL,
                amount NUMERIC(10,2) NOT NULL CHECK (amount > 0),
                payment_method VARCHAR(50) NOT NULL,
                status VARCHAR(20) DEFAULT 'PENDING'
                    CHECK (status IN ('PENDING', 'SUCCESS', 'FAILED', 'REFUNDED')),
                transaction_id VARCHAR(150) UNIQUE,
                razorpay_order_id VARCHAR(100),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);

        await pool.query(`
            ALTER TABLE payments
            ADD COLUMN IF NOT EXISTS razorpay_order_id VARCHAR(100);
        `);

        await pool.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_razorpay_order_id
            ON payments(razorpay_order_id)
            WHERE razorpay_order_id IS NOT NULL;
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS payment_transactions (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                payment_id UUID NOT NULL
                    REFERENCES payments(id) ON DELETE CASCADE,
                transaction_reference VARCHAR(150) UNIQUE,
                amount NUMERIC(10,2) NOT NULL CHECK (amount > 0),
                status VARCHAR(20) NOT NULL
                    CHECK (status IN ('PENDING', 'SUCCESS', 'FAILED', 'REFUNDED')),
                failure_reason TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);

        await pool.query(`
            CREATE INDEX IF NOT EXISTS idx_payments_order_id
            ON payments(order_id);
        `);

        await pool.query(`
            CREATE INDEX IF NOT EXISTS idx_payments_user_id
            ON payments(user_id);
        `);

        await pool.query(`
            CREATE INDEX IF NOT EXISTS idx_transactions_payment_id
            ON payment_transactions(payment_id);
        `);

        console.log("Payment Tables Created Successfully");

    } catch (error) {
        console.log("Database Connection Error:", error.message);
        throw error;
    }
};

module.exports = { pool, connectDB };
