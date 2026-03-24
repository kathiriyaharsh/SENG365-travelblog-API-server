import {RequestHandler} from "express";
import Logger from "../../config/logger";
import * as Blog from "../models/blog.model";
import { getUserFromToken, getUserById } from "../models/user.model";

export const getAllBlogs: RequestHandler = async (req, res) => {
    try {
        const { startIndex, count, q, categoryIds, cityIds, numReactions, creatorId, sortBy, interactedByMe } = req.query;

        // Validate all fields
        if (startIndex !== undefined && (isNaN(Number(startIndex)) || Number(startIndex) < 0)) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }

        if (count !== undefined && (isNaN(Number(count)) || Number(count) < 0)) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }

        const validSorts = ['ALPHABETICAL_ASC','ALPHABETICAL_DESC','REACTIONS_ASC','REACTIONS_DESC','CREATED_ASC','CREATED_DESC'];
        if (sortBy !== undefined && !validSorts.includes(sortBy as string)) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }

        if (numReactions !== undefined && (isNaN(Number(numReactions)) || Number(numReactions) < 0)) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }

        if (creatorId !== undefined && isNaN(Number(creatorId))) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }

        // categoryIds
        let parsedCategoryIds: number[] | undefined;
        if (categoryIds !== undefined) {
            const raw = Array.isArray(categoryIds) ? categoryIds : [categoryIds];
            parsedCategoryIds = raw.map(Number);
            if (parsedCategoryIds.some(isNaN)) {
                res.statusMessage = "Bad Request";
                res.status(400).send();
                return;
            }
            for (const catId of parsedCategoryIds) {
                const exists = await Blog.categoryExists(catId);
                if (!exists) {
                    res.statusMessage = "Bad Request";
                    res.status(400).send();
                    return;
                }
            }
        }

        // cityIds
        let parsedCityIds: number[] | undefined;
        if (cityIds !== undefined) {
            const raw = Array.isArray(cityIds) ? cityIds : [cityIds];
            parsedCityIds = raw.map(Number);
            if (parsedCityIds.some(isNaN)) {
                res.statusMessage = "Bad Request";
                res.status(400).send();
                return;
            }
            for (const cityId of parsedCityIds) {
                const exists = await Blog.cityExists(cityId);
                if (!exists) {
                    res.statusMessage = "Bad Request";
                    res.status(400).send();
                    return;
                }
            }
        }

        // interactedByMe
        let authUserId: number | undefined;
        if (interactedByMe === 'true') {
            const token = req.headers['x-authorization'] as string;
            if (!token) {
                res.statusMessage = "Unauthorized";
                res.status(401).send();
                return;
            }
            const authUser = await getUserFromToken(token);
            if (!authUser) {
                res.statusMessage = "Unauthorized";
                res.status(401).send();
                return;
            }
            authUserId = authUser.id;
        }

        const filters = {
            startIndex: startIndex !== undefined ? Number(startIndex) : undefined,
            count:      count !== undefined ? Number(count) : undefined,
            q:          q as string | undefined,
            categoryIds: parsedCategoryIds,
            cityIds:    parsedCityIds,
            numReactions: numReactions !== undefined ? Number(numReactions) : undefined,
            creatorId:  creatorId !== undefined ? Number(creatorId) : undefined,
            sortBy:     (sortBy as string) || 'CREATED_DESC',
            interactedByMe: interactedByMe === 'true', authUserId,
        };

        const result = await Blog.getAll(filters);
        res.status(200).json(result);
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}

export const getBlog: RequestHandler = async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (isNaN(id)) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }
        const blog = await Blog.getById(id);
        if (!blog) {
            res.statusMessage = "Not Found";
            res.status(404).send();
            return;
        }
        res.status(200).json(blog);
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}

export const addBlog: RequestHandler = async (req, res) => {
    try {
        const token = req.headers['x-authorization'] as string;
        if (!token) {
            res.statusMessage = "Unauthorized";
            res.status(401).send();
            return;
        }
        const authUser = await getUserFromToken(token);
        if (!authUser) {
            res.statusMessage = "Unauthorized";
            res.status(401).send();
            return;
        }

        const { title, description, cityId, categoryIds, series } = req.body;

        // Required fields
        if (!title || typeof title !== 'string' || title.trim().length === 0 || title.length > 128) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }
        if (!description || typeof description !== 'string' || description.trim().length === 0 || description.length > 1024) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }
        if (cityId === undefined || isNaN(Number(cityId))) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }
        if (!categoryIds || !Array.isArray(categoryIds) || categoryIds.length === 0) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }

        // Validate city
        const cityValid = await Blog.cityExists(Number(cityId));
        if (!cityValid) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }

        // Validate categories
        for (const catId of categoryIds) {
            const parseId = Number(catId);

            if (isNaN(parseId) || parseId <= 0) {
                res.statusMessage = "Bad Request";
                res.status(400).send();
                return;
            }

            const exists = await Blog.categoryExists(parseId);
            if (!exists) {
                res.statusMessage = "Bad Request";
                res.status(400).send();
                return;
            }
        }

        // Validate series
        if (series !== undefined) {
            if (typeof series !== 'string' || series.trim().length === 0 || series.length > 64) {
                res.statusMessage = "Bad Request";
                res.status(400).send();
                return;
            }
            const taken = await Blog.seriesExistsByOtherUser(series, authUser.id);
            if (taken) {
                res.statusMessage = "Forbidden: Another user has already used this series";
                res.status(403).send();
                return;
            }
        }

        const blogId = await Blog.insert(title, description, Number(cityId), categoryIds.map(Number), authUser.id, series);
        res.status(201).json({ blogId });
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}

export const updateBlog: RequestHandler = async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (isNaN(id)) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }

        const token = req.headers['x-authorization'] as string;
        if (!token) {
            res.statusMessage = "Unauthorized";
            res.status(401).send();
            return;
        }

        const authUser = await getUserFromToken(token);
        if (!authUser) {
            res.statusMessage = "Unauthorized";
            res.status(401).send();
            return;
        }

        const creatorId = await Blog.getCreatorId(id);
        if (creatorId === null) {
            res.statusMessage = "Not Found";
            res.status(404).send();
            return;
        }
        if (creatorId !== authUser.id) {
            res.statusMessage = "Forbidden";
            res.status(403).send();
            return;
        }

        const { title, description, cityId, categoryIds, series } = req.body;

        // Validate all fields
        if (title !== undefined && (typeof title !== 'string' || title.trim().length === 0 || title.length > 128)) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }

        if (description !== undefined && (typeof description !== 'string' || description.trim().length === 0 || description.length > 1024)) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }

        if (cityId !== undefined) {
            if (isNaN(Number(cityId))) {
                res.statusMessage = "Bad Request";
                res.status(400).send();
                return;
            }
            const cityValid = await Blog.cityExists(Number(cityId));
            if (!cityValid) {
                res.statusMessage = "Bad Request";
                res.status(400).send();
                return;
            }
        }

        if (categoryIds !== undefined) {
            if (!Array.isArray(categoryIds) || categoryIds.length === 0) {
                res.statusMessage = "Bad Request";
                res.status(400).send();
                return;
            }
            for (const catId of categoryIds) {
                const parseId = Number(catId);
                if (isNaN(parseId) || parseId <= 0) {
                    res.statusMessage = "Bad Request";
                    res.status(400).send();
                    return;
                }
                const exists = await Blog.categoryExists(parseId);
                if (!exists) {
                    res.statusMessage = "Bad Request";
                    res.status(400).send();
                    return;
                }
            }
        }

        // Series: can't change if already set, but can add if not set
        if (series !== undefined) {
            const existingSeries = await Blog.getSeries(id);
            if (existingSeries !== null) {
                // series is already set - cannot change it
                res.statusMessage = "Forbidden: May not change the series of a blog once it is set";
                res.status(403).send();
                return;
            }
            if (typeof series !== 'string' || series.trim().length === 0 || series.length > 64) {
                res.statusMessage = "Bad Request";
                res.status(400).send();
                return;
            }
            const taken = await Blog.seriesExistsByOtherUser(series, authUser.id);
            if (taken) {
                res.statusMessage = "Forbidden: Another user has already used this series";
                res.status(403).send();
                return;
            }
        }

        const updateFields: any = {};
        if (title !== undefined) updateFields.title = title;
        if (description !== undefined) updateFields.description = description;
        if (cityId !== undefined) updateFields.cityId = Number(cityId);
        if (categoryIds !== undefined) updateFields.categoryIds = categoryIds.map(Number);
        if (series !== undefined) updateFields.series = series;

        await Blog.alter(id, updateFields);
        res.status(200).send();
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}

export const deleteBlog: RequestHandler = async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (isNaN(id)) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }

        const token = req.headers['x-authorization'] as string;
        if (!token) {
            res.statusMessage = "Unauthorized";
            res.status(401).send();
            return;
        }
        const authUser = await getUserFromToken(token);
        if (!authUser) {
            res.statusMessage = "Unauthorized";
            res.status(401).send();
            return;
        }

        const creatorId = await Blog.getCreatorId(id);
        if (creatorId === null) {
            res.statusMessage = "Not Found";
            res.status(404).send();
            return;
        }
        if (creatorId !== authUser.id) {
            res.statusMessage = "Forbidden: Only the creator of a blog may delete it";
            res.status(403).send();
            return;
        }

        const commented = await Blog.hasComments(id);
        if (commented) {
            res.statusMessage = "Forbidden: Cannot delete a blog with one or more comments";
            res.status(403).send();
            return;
        }

        await Blog.remove(id);
        res.status(200).send();
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}

export const getCategories: RequestHandler = async(req, res): Promise<void> => {
    try {
        const categories = await Blog.getAllCategories();
        res.status(200).json(categories);
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}

export const getCities: RequestHandler = async(req, res): Promise<void> => {
    try {
        const cities = await Blog.getAllCities();
        res.status(200).json(cities);
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}

export const getSeries: RequestHandler = async (req, res): Promise<void> => {
    try {
        const id = Number(req.params.id);
        if (isNaN(id)) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }
        const user = await getUserById(id);
        if (!user) {
            res.statusMessage = "Not Found";
            res.status(404).send();
            return;
        }
        const series = await Blog.getSeriesByUser(id);
        res.status(200).json(series);
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}
