const mysql = require('mysql2/promise');
require('dotenv').config();

// In-memory storage fallback for demo purposes
const memoryStore = {
    users: [],
    nextId: 1
};

let pool = null;
let useMemoryStore = false;

const createPool = () => {
    return mysql.createPool({
        host: process.env.DB_HOST,
        port: parseInt(process.env.DB_PORT) || 3306,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME,
        ssl: {
            rejectUnauthorized: false
        },
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0
    });
};

const initializeDatabase = async () => {
    try {
        pool = createPool();
        const connection = await pool.getConnection();
        
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS users (
                id INT AUTO_INCREMENT PRIMARY KEY,
                username VARCHAR(255) NOT NULL UNIQUE,
                email VARCHAR(255) NOT NULL UNIQUE,
                phone VARCHAR(20) NOT NULL,
                password VARCHAR(255) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);
        
        console.log('✅ Connected to Aiven MySQL database');
        connection.release();
    } catch (error) {
        console.warn('⚠️  Could not connect to MySQL, using in-memory store for demo');
        console.warn('   Error:', error.message);
        useMemoryStore = true;
        pool = null;
    }
};

// Wrapper functions that work with both MySQL and in-memory store
const db = {
    async execute(sql, params) {
        if (useMemoryStore) {
            return executeMemory(sql, params);
        }
        return pool.execute(sql, params);
    }
};

const executeMemory = (sql, params) => {
    const sqlLower = sql.toLowerCase();
    
    if (sqlLower.includes('select * from users where email = ?') && !sqlLower.includes('or username')) {
        const email = params[0];
        const user = memoryStore.users.find(u => u.email === email);
        return [user ? [user] : [], []];
    }
    
    if (sqlLower.includes('select * from users where email = ? or username = ?')) {
        const [email, username] = params;
        const users = memoryStore.users.filter(u => u.email === email || u.username === username);
        return [users, []];
    }
    
    if (sqlLower.includes('select id, username, email, phone, created_at from users where id = ?')) {
        const id = params[0];
        const user = memoryStore.users.find(u => u.id === id);
        return [user ? [{ id: user.id, username: user.username, email: user.email, phone: user.phone, created_at: user.created_at }] : [], []];
    }
    
    if (sqlLower.includes('insert into users')) {
        const [username, email, phone, password] = params;
        const newUser = {
            id: memoryStore.nextId++,
            username,
            email,
            phone,
            password,
            created_at: new Date()
        };
        memoryStore.users.push(newUser);
        return [{ insertId: newUser.id }, []];
    }
    
    return [[], []];
};

module.exports = { pool: db, initializeDatabase, useMemoryStore };
