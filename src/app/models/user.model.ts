import {getPool} from "../../config/db";
import { RowDataPacket, ResultSetHeader } from 'mysql2';
import Logger from '../../config/logger';

const getUserByEmail = async (email: string): Promise<any> => {
    const conn = await getPool().getConnection();
    const query = 'SELECT * FROM user WHERE email = ?';

    try {
        const [result] = await conn.query<RowDataPacket[]>(query, [email]);
        return result.length > 0 ? result[0] : null;
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const getUserFromToken = async (token: string): Promise<any> => {
    if (!token) return null;
    const conn = await getPool().getConnection();
    const query = 'SELECT id FROM user WHERE auth_token = ?';

    try {
        const [result] = await conn.query<RowDataPacket[]>(query, [token]);
        return result.length > 0 ? result[0] : null;
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const getUserById = async (id: number): Promise<any> => {
    const conn = await getPool().getConnection();
    const query = 'SELECT * FROM user WHERE id = ?';

    try {
        const [result] = await conn.query<RowDataPacket[]>(query, [id]);
        return result.length > 0 ? result[0] : null;
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const emailInUse = async (email: string, excludeId?: number): Promise<boolean> => {
    const conn = await getPool().getConnection();

    try {
        let query = 'SELECT id FROM user WHERE email = ?';
        const params: any[] = [email];
        if (excludeId !== undefined) {
            query += ' AND id != ?';
            params.push(excludeId);
        }
        const [result] = await conn.query<RowDataPacket[]>(query, params);
        return result.length > 0;
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const insertUser = async (email: string, firstName: string, lastName: string, hashedPassword: string): Promise<number> => {
    const conn = await getPool().getConnection();
    const query = 'INSERT INTO user (email, first_name, last_name, password) VALUES (?, ?, ?, ?)'

    try {
        const [result] = await conn.query<ResultSetHeader>(query, [email, firstName, lastName, hashedPassword]);
        return result.insertId;
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const updateUser = async (id: number, fields: any): Promise<void> => {
    const conn = await getPool().getConnection();

    try {
        const valueList: string[] = [];
        const values: any[] = [];

        if (fields.email !== undefined)     { valueList.push('email = ?');      values.push(fields.email); }
        if (fields.firstName !== undefined) { valueList.push('first_name = ?'); values.push(fields.firstName); }
        if (fields.lastName !== undefined)  { valueList.push('last_name = ?');  values.push(fields.lastName); }
        if (fields.password !== undefined)  { valueList.push('password = ?');   values.push(fields.password); }

        if (valueList.length === 0) return;
        values.push(id);
        const query = `UPDATE user SET ${valueList.join(', ')} WHERE id = ?`;
        await conn.query(query, values);
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const setAuthToken = async (id: number, token: string): Promise<void> => {
    const conn = await getPool().getConnection();
    const query = 'UPDATE user SET auth_token = ? WHERE id = ?';

    try {
        await conn.query(query, [token, id]);
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const clearAuthToken = async (id: number): Promise<void> => {
    const conn = await getPool().getConnection();
    const query = 'UPDATE user SET auth_token = NULL WHERE id = ?';

    try {
        await conn.query(query, [id]);
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const getImage = async (userId: number): Promise<string | null | undefined> => {
    const conn = await getPool().getConnection();
    const query = 'SELECT image_filename FROM user WHERE id = ?';

    try {
        const [result] = await conn.query<RowDataPacket[]>(query, [userId]);
        if (result.length === 0) return undefined; // user not found
        return result[0].image_filename ?? null; // null = no image
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const setImage = async (userId: number, filename: string): Promise<void> => {
    const conn = await getPool().getConnection();
    const query = 'UPDATE user SET image_filename = ? WHERE id = ?';

    try {
        await conn.query(query, [filename, userId]);
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const removeImage = async (userId: number): Promise<void> => {
    const conn = await getPool().getConnection();
    const query = 'UPDATE user SET image_filename = NULL WHERE id = ?';

    try {
        await conn.query(query, [userId]);
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

export { getUserByEmail, getUserFromToken, getUserById, emailInUse, insertUser, updateUser, setAuthToken, clearAuthToken, getImage, setImage, removeImage }