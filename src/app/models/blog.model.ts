import {getPool} from "../../config/db";
import { RowDataPacket, ResultSetHeader } from "mysql2";
import Logger from "../../config/logger";
import fs from "mz/fs";
import path from "path";

const imageDir = path.join(__dirname, '../../../storage/images');
const VALID_REACTIONS = ['REACTION_1', 'REACTION_2', 'REACTION_3', 'REACTION_4', 'REACTION_5'];

const getAll = async (filters: any): Promise<any> => {
    const conn = await getPool().getConnection();

    try {
        const conditions: string[] = [];
        const values: any[] = [];

        if (filters.q) {
            conditions.push('(b.title LIKE ? OR b.description LIKE ?)');
            values.push(`%${filters.q}%`, `%${filters.q}%`);
        }

        if (filters.categoryIds && filters.categoryIds.length > 0) {
            conditions.push(`b.id IN (
                SELECT blog_id FROM blog_categories WHERE category_id IN (${filters.categoryIds.map(() => '?').join(',')})
            )`);
            values.push(...filters.categoryIds);
        }

        if (filters.cityIds && filters.cityIds.length > 0) {
            conditions.push(`b.city_id IN (${filters.cityIds.map(() => '?').join(',')})`);
            values.push(...filters.cityIds);
        }

        if (filters.numReactions !== undefined && filters.numReactions > 0) {
            conditions.push(`(SELECT COUNT(*) FROM blog_reactions WHERE blog_id = b.id) >= ?`);
            values.push(filters.numReactions);
        }

        if (filters.creatorId !== undefined) {
            conditions.push('b.creator_id = ?');
            values.push(filters.creatorId);
        }

        if (filters.interactedByMe && filters.authUserId) {
            conditions.push(`(
                EXISTS (SELECT 1 FROM blog_reactions WHERE blog_id = b.id AND user_id = ?)
                OR EXISTS (SELECT 1 FROM blog_comments WHERE blog_id = b.id AND user_id = ?)
            )`);
            values.push(filters.authUserId, filters.authUserId);
        }

        const whereClause = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

        const sortMap: Record<string, string> = {
            ALPHABETICAL_ASC:  'b.title ASC, b.id ASC',
            ALPHABETICAL_DESC: 'b.title DESC, b.id ASC',
            REACTIONS_ASC:     'numReactions ASC, b.id ASC',
            REACTIONS_DESC:    'numReactions DESC, b.id ASC',
            CREATED_ASC:       'b.creation_date ASC, b.id ASC',
            CREATED_DESC:      'b.creation_date DESC, b.id ASC',
        };
        const orderBy = sortMap[filters.sortBy] || 'b.creation_date DESC, b.id ASC';

        const query = `
            SELECT
                b.id AS blogId, b.title, b.city_id, b.creator_id, u.first_name, u.last_name, b.series, b.creation_date,
                (SELECT COUNT(*) FROM blog_reactions WHERE blog_id = b.id) AS numReactions,
                (SELECT GROUP_CONCAT(category_id) FROM blog_categories WHERE blog_id = b.id) AS categoryIds
            FROM blog b
            JOIN user u ON b.creator_id = u.id
            ${whereClause}
            ORDER BY ${orderBy}
        `;

        const countQuery = `SELECT COUNT(*) AS total FROM (${query}) AS sub`;
        const [countRows] = await conn.query<RowDataPacket[]>(countQuery, [...values]);
        const total = countRows[0].total;

        let paginatedQuery = query;
        const paginatedParams = [...values];

        if (filters.count !== undefined) {
            paginatedQuery += ' LIMIT ?';
            paginatedParams.push(filters.count);
        }
        if (filters.startIndex !== undefined && filters.startIndex > 0) {
            if (filters.count === undefined) {
                paginatedQuery += ' LIMIT 1000000';
            }
            paginatedQuery += ' OFFSET ?';
            paginatedParams.push(filters.startIndex);
        }

        const [result] = await conn.query<RowDataPacket[]>(paginatedQuery, paginatedParams);

        const blogs = result.map(each => ({
            blogId:           each.blogId,
            title:            each.title,
            cityId:           each.city_id,
            creatorId:        each.creator_id,
            creatorFirstName: each.first_name,
            creatorLastName:  each.last_name,
            numReactions:     Number(each.numReactions),
            categoryIds:      each.categoryIds ? each.categoryIds.split(',').map(Number) : [],
            series:           each.series || null,
            creationDate:     each.creation_date,
        }));
        return { blogs, count: total };
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
}

const getById = async (id: number): Promise<any> => {
    const conn = await getPool().getConnection();
    const query = `
            SELECT
                b.id AS blogId, b.title, b.description, b.city_id, b.creator_id,
                u.first_name, u.last_name, b.series, b.creation_date,
                (SELECT COUNT(*) FROM blog_reactions WHERE blog_id = b.id) AS numReactions,
                (SELECT COUNT(DISTINCT user_id) FROM blog_comments WHERE blog_id = b.id) AS numberOfUniqueCommenters,
                (SELECT GROUP_CONCAT(category_id) FROM blog_categories WHERE blog_id = b.id) AS categoryIds
            FROM blog b
            JOIN user u ON b.creator_id = u.id
            WHERE b.id = ?
            `;

    try {
        const [result] = await conn.query<RowDataPacket[]>(query, [id]);
        if (result.length === 0) return null;
        const blog = result[0]
        return {
            "blogId": blog.blogId,
            "title": blog.title,
            "cityId": blog.city_id,
            "creatorId": blog.creator_id,
            "creatorFirstName": blog.first_name,
            "creatorLastName": blog.last_name,
            "numReactions": Number(blog.numReactions),
            "categoryIds": blog.categoryIds ? blog.categoryIds.split(',').map(Number) : [],
            "series": blog.series || null,
            "creationDate": blog.creation_date,
            "description": blog.description,
            "numberOfUniqueCommenters": Number(blog.numberOfUniqueCommenters),
        }
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
}

const insert = async (title: string, description: string, cityId: number, categoryIds: number[], creatorId: number, series?: string): Promise<number> => {
    const conn = await getPool().getConnection();
    const query = 'INSERT INTO blog (title, description, creation_date, series, creator_id, city_id) VALUES (?, ?, NOW(), ?, ?, ?)';

    try {
        const [result] = await conn.query<ResultSetHeader>(query, [title, description, series || null, creatorId, cityId]);
        const blogId = result.insertId;

        for (const catId of categoryIds) {
            await conn.query('INSERT INTO blog_categories (blog_id, category_id) VALUES (?, ?)', [blogId, catId]);
        }
        return blogId;
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
}

const alter = async (id: number, fields: any): Promise<void> => {
    const conn = await getPool().getConnection();

    try {
        const valueList: string[] = [];
        const values: any[] = [];

        if (fields.title !== undefined) { valueList.push('title = ?'); values.push(fields.title); }
        if (fields.description !== undefined) { valueList.push('description = ?'); values.push(fields.description); }
        if (fields.cityId !== undefined) { valueList.push('city_id = ?'); values.push(fields.cityId); }
        if (fields.series !== undefined) { valueList.push('series = ?'); values.push(fields.series); }

        if (valueList.length > 0) {
            values.push(id);
            const query = `UPDATE blog SET ${valueList.join(', ')} WHERE id = ?`;
            await conn.query(query, values);
        }

        if (fields.categoryIds !== undefined) {
            await conn.query('DELETE FROM blog_categories WHERE blog_id = ?', [id]);
            for (const catId of fields.categoryIds) {
                await conn.query('INSERT INTO blog_categories (blog_id, category_id) VALUES (?, ?)', [id, catId]);
            }
        }
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
}

const remove = async (id: number): Promise<void> => {
    const conn = await getPool().getConnection();
    const query = 'DELETE FROM blog WHERE id = ?';

    try {
        await conn.query(query, [id]);
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
}

const getAllCities = async (): Promise<any[]> => {
    const conn = await getPool().getConnection();
    const query = 'SELECT id AS cityId, name FROM city';

    try {
        const [result] = await conn.query<RowDataPacket[]>(query);
        return result;
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
}

const getAllCategories = async (): Promise<any[]> => {
    const conn = await getPool().getConnection();
    const query = 'SELECT id AS categoryId, name FROM category';

    try {
        const [result] = await conn.query<RowDataPacket[]>(query);
        return result;
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
}

const categoryExists = async (id: number): Promise<boolean> => {
    const conn = await getPool().getConnection();
    const query = 'SELECT id FROM category WHERE id = ?';

    try {
        const [result] = await conn.query<RowDataPacket[]>(query, [id]);
        return result.length > 0;
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const cityExists = async (id: number): Promise<boolean> => {
    const conn = await getPool().getConnection();
    const query = 'SELECT id FROM city WHERE id = ?';

    try {
        const [result] = await conn.query<RowDataPacket[]>(query, [id]);
        return result.length > 0;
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

const seriesExistsByOtherUser = async (series: string, creatorId: number): Promise<boolean> => {
    const conn = await getPool().getConnection();
    const query = 'SELECT id FROM blog WHERE LOWER(series) = LOWER(?) AND creator_id != ?';

    try {
        const [rows] = await conn.query<RowDataPacket[]>(query, [series, creatorId]);
        return rows.length > 0;
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const getCreatorId = async (id: number): Promise<number | null> => {
    const conn = await getPool().getConnection();
    const query = 'SELECT creator_id FROM blog WHERE id = ?';

    try {
        const [result] = await conn.query<RowDataPacket[]>(query, [id]);
        if (result.length === 0) return null;
        return result[0].creator_id;
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const getSeries = async (id: number): Promise<string | null> => {
    const conn = await getPool().getConnection();
    const query = 'SELECT series FROM blog WHERE id = ?';

    try {
        const [result] = await conn.query<RowDataPacket[]>(query, [id]);
        if (result.length === 0) return undefined; // blog not found
        return result[0].series ?? null;
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const hasComments = async (id: number): Promise<boolean> => {
    const conn = await getPool().getConnection();
    const query = 'SELECT COUNT(*) AS total FROM blog_comments WHERE blog_id = ?';

    try {
        const [result] = await conn.query<RowDataPacket[]>(query, [id]);
        return result[0].total > 0;
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const getUserById = async (id: number): Promise<any> => {
    const conn = await getPool().getConnection();
    const query = 'SELECT id FROM user WHERE id = ?';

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

const getSeriesByUser = async (id: number): Promise<string[]> => {
    const conn = await getPool().getConnection();
    const query = 'SELECT DISTINCT series FROM blog WHERE creator_id = ? AND series IS NOT NULL';

    try {
        const [result] = await conn.query<RowDataPacket[]>(query,[id]);
        return result.map(r => r.series);
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const getImage = async (blogId: number): Promise<string | null> => {
    const conn = await getPool().getConnection();
    const query = 'SELECT image_filename FROM blog WHERE id = ?';

    try {
        const [result] = await conn.query<RowDataPacket[]>(query, [blogId]);
        if (result.length === 0) return undefined; // blog not found
        return result[0].image_filename ?? null;
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const setImage = async (blogId: number, filename: string): Promise<void> => {
    const conn = await getPool().getConnection();
    const query = 'UPDATE blog SET image_filename = ? WHERE id = ?';

    try {
        await conn.query(query, [filename, blogId]);
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const readImageFile = async (filename: string): Promise<Buffer> => {
    try {
        return await fs.readFile(path.join(imageDir, filename));
    } catch (err) {
        Logger.error(err);
        throw err;
    }
};

const imageFileExists = async (filename: string): Promise<boolean> => {
    try {
        return await fs.exists(path.join(imageDir, filename));
    } catch (err) {
        Logger.error(err);
        throw err;
    }
};

const saveImageFile = async (filename: string, data: Buffer): Promise<void> => {
    try {
        await fs.writeFile(path.join(imageDir, filename), data);
    } catch (err) {
        Logger.error(err);
        throw err;
    }
};

const getAllReactions = async (blogId: number): Promise<any[]> => {
    const conn = await getPool().getConnection();
    const query = 'SELECT user_id AS userId, reaction FROM blog_reactions WHERE blog_id = ?';

    try {
        const [result] = await conn.query<RowDataPacket[]>(query, [blogId]);
        return result;
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const blogExists = async (blogId: number): Promise<boolean> => {
    const conn = await getPool().getConnection();
    const query = 'SELECT id FROM blog WHERE id = ?';

    try {
        const [result] = await conn.query<RowDataPacket[]>(query, [blogId]);
        return result.length > 0;
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const isValidReaction = (reaction: string): boolean => {
    return VALID_REACTIONS.includes(reaction);
};

const addReaction = async (blogId: number, userId: number, reaction: string): Promise<void> => {
    const conn = await getPool().getConnection();
    const query = `INSERT INTO blog_reactions (blog_id, user_id, reaction)
             VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE reaction = VALUES(reaction)`

    try {
        await conn.query(query, [blogId, userId, reaction]);
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const getUserReaction = async (blogId: number, userId: number): Promise<string | null> => {
    const conn = await getPool().getConnection();
    const query = 'SELECT reaction FROM blog_reactions WHERE blog_id = ? AND user_id = ?'

    try {
        const [result] = await conn.query<RowDataPacket[]>(query, [blogId, userId]);
        return result.length > 0 ? result[0].reaction : null;
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const deleteReaction = async (blogId: number, userId: number): Promise<void> => {
    const conn = await getPool().getConnection();
    const query = 'DELETE FROM blog_reactions WHERE blog_id = ? AND user_id = ?'

    try {
        await conn.query(query, [blogId, userId]);
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const getAllComments = async (blogId: number): Promise<any[]> => {
    const conn = await getPool().getConnection();
    const query = `SELECT bc.id, bc.user_id, bc.comment, u.first_name, u.last_name, bc.timestamp, bc.parent_id
                FROM blog_comments bc
                JOIN user u ON bc.user_id = u.id
                WHERE bc.blog_id = ?
                ORDER BY bc.timestamp DESC`

    try {
        const [result] = await conn.query<RowDataPacket[]>(query, [blogId]);
        return result.map(each => ({
            commentId:          each.id,
            commenterId:        each.user_id,
            comment:            each.comment,
            commenterFirstName: each.first_name,
            commenterLastName:  each.last_name,
            timestamp:          each.timestamp,
            parentId:           each.parent_id ?? null,
        }));
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const getCommentById = async (commentId: number): Promise<any> => {
    const conn = await getPool().getConnection();
    const query = 'SELECT id, blog_id, parent_id FROM blog_comments WHERE id = ?';

    try {
        const [result] = await conn.query<RowDataPacket[]>(query, [commentId]);
        return result.length > 0 ? result[0] : null;
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

const insertComment = async (blogId: number, userId: number, comment: string, parentId?: number): Promise<void> => {
    const conn = await getPool().getConnection();
    const query = 'INSERT INTO blog_comments (blog_id, user_id, comment, parent_id) VALUES (?, ?, ?, ?)'

    try {
        await conn.query(query, [blogId, userId, comment, parentId ?? null]);
    } catch (err) {
        Logger.error(err.sql);
        throw err;
    } finally {
        conn.release();
    }
};

export { getAll, getById, insert, alter, remove, getAllCities, getAllCategories, categoryExists, cityExists,
    getUserFromToken, seriesExistsByOtherUser, getCreatorId, getSeries, hasComments, getUserById, getSeriesByUser,
    getImage, setImage, readImageFile, imageFileExists, saveImageFile, getAllReactions, blogExists, isValidReaction,
    addReaction, getUserReaction, deleteReaction, getAllComments, getCommentById, insertComment };