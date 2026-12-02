const bcrypt = require("bcrypt");

const jwt = require("jsonwebtoken");

const { pool } = require('../config/db');

const register = async (req, res) => {
    try {
        const { name, email, password } = req.body;
       

        if (!name || !email || !password) {
            return res.status(400).json({
                message: "name email password are required"
            });

        }

        const existingUser = await pool.query(
            `SELECT id FROM users WHERE email = $1`,
            [email]
        );

        if (existingUser.rowCount.length > 0) {
            return res.status(409).json({
                message: "email is already registered"
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        const result = await pool.query(
            `INSERT into users
        (name, email, password)
        VALUES
        ($1, $2, $3)
        
        RETURNING
        id, name, email, created_at`,
            [name, email, hashedPassword]
        );

        res.status(201).json({
            message: "user created successfully",
            user: result.rows[0]
        });

    }
    catch (error) {
        console.log(error);

        res.status(500).json({
            message: "server error"
        });
    }
}



const login = async (req, res) => {
    try {
        const { email, password } = req.body;
        const result = await pool.query(`
            SELECT * FROM users WHERE email = $1`,
            [email]);
        if (result.rows.length == 0) {
            return rs.status(401).json({
                message: "invalid email or password"
            });

        }


        const user = result.rows[0];

        const passwordMatch = await bcrypt.compare(password, user.password);

        if (!passwordMatch) {
            return res.status(401).json({
                message: "invalid email or password"
            });

        }

        const token = jwt.sign({
            id: user.id,
            email: user.email
        },
            process.env.JWT_SECRET,
            {
                expiresIn: "1d"
            })
        res.json({
            message:
                "Login successful",

            token
        });
    }
    catch(error){
        console.log(error);
        res.status(500).json({
            message: "server error"
        });
    };
}



module.exports = { register, login };