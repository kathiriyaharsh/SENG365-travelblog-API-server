import {RequestHandler} from "express";
import Logger from "../../config/logger";
import * as Blog from "../models/blog.model";
import { getUserFromToken, getUserById } from "../models/user.model";
import { sendError } from "../services/errorMessage";

export const getAllBlogs: RequestHandler = async (req, res) => {
    try {
        const { startIndex, count, q, categoryIds, cityIds, numReactions, creatorId, sortBy, interactedByMe } = req.query;

        // Validate all fields
        if (startIndex !== undefined && (isNaN(Number(startIndex)) || Number(startIndex) < 0)) return sendError(res, 400, "Bad Request");

        if (count !== undefined && (isNaN(Number(count)) || Number(count) < 0)) return sendError(res, 400, "Bad Request");

        const validSorts = ['ALPHABETICAL_ASC','ALPHABETICAL_DESC','REACTIONS_ASC','REACTIONS_DESC','CREATED_ASC','CREATED_DESC'];
        if (sortBy !== undefined && !validSorts.includes(sortBy as string)) return sendError(res, 400, "Bad Request");

        if (numReactions !== undefined && (isNaN(Number(numReactions)) || Number(numReactions) < 0)) return sendError(res, 400, "Bad Request");

        if (creatorId !== undefined && isNaN(Number(creatorId))) return sendError(res, 400, "Bad Request");

        // categoryIds
        let parsedCategoryIds: number[] | undefined;
        if (categoryIds !== undefined) {
            const raw = Array.isArray(categoryIds) ? categoryIds : [categoryIds];
            parsedCategoryIds = raw.map(Number);
            if (parsedCategoryIds.some(isNaN)) return sendError(res, 400, "Bad Request");

            for (const catId of parsedCategoryIds) {
                const exists = await Blog.categoryExists(catId);
                if (!exists) return sendError(res, 400, "Bad Request");
            }
        }

        // cityIds
        let parsedCityIds: number[] | undefined;
        if (cityIds !== undefined) {
            const raw = Array.isArray(cityIds) ? cityIds : [cityIds];
            parsedCityIds = raw.map(Number);
            if (parsedCityIds.some(isNaN)) return sendError(res, 400, "Bad Request");

            for (const cityId of parsedCityIds) {
                const exists = await Blog.cityExists(cityId);
                if (!exists) return sendError(res, 400, "Bad Request");
            }
        }

        // interactedByMe
        let authUserId: number | undefined;
        if (interactedByMe === 'true') {
            const token = req.headers['x-authorization'] as string;
            if (!token) return sendError(res, 401, "Unauthorized");

            const authUser = await getUserFromToken(token);
            if (!authUser) return sendError(res, 401, "Unauthorized");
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
        if (isNaN(id)) return sendError(res, 400, "Bad Request");

        const blog = await Blog.getById(id);
        if (!blog) return sendError(res, 404, "Not Found");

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
        if (!token) return sendError(res, 401, "Unauthorized");

        const authUser = await getUserFromToken(token);
        if (!authUser) return sendError(res, 401, "Unauthorized");

        const { title, description, cityId, categoryIds, series } = req.body;

        if (!title || typeof title !== 'string' || title.trim().length === 0 || title.length > 128) return sendError(res, 400, "Bad Request");

        if (!description || typeof description !== 'string' || description.trim().length === 0 || description.length > 1024)
            return sendError(res, 400, "Bad Request");

        if (cityId === undefined || isNaN(Number(cityId))) return sendError(res, 400, "Bad Request");

        if (!categoryIds || !Array.isArray(categoryIds) || categoryIds.length === 0) return sendError(res, 400, "Bad Request");

        // city
        const cityValid = await Blog.cityExists(Number(cityId));
        if (!cityValid) return sendError(res, 400, "Bad Request");

        // categories
        for (const catId of categoryIds) {
            const parseId = Number(catId);

            if (isNaN(parseId) || parseId <= 0) return sendError(res, 400, "Bad Request");

            const exists = await Blog.categoryExists(parseId);
            if (!exists) return sendError(res, 400, "Bad Request");
        }

        // series
        if (series !== undefined) {
            if (typeof series !== 'string' || series.trim().length === 0 || series.length > 64) return sendError(res, 400, "Bad Request");
            const taken = await Blog.seriesExistsByOtherUser(series, authUser.id);
            if (taken) return sendError(res, 403, "Forbidden: Another user has already used this series");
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
        if (isNaN(id)) return sendError(res, 400, "Bad Request");

        const token = req.headers['x-authorization'] as string;
        if (!token) return sendError(res, 401, "Unauthorized");

        const authUser = await getUserFromToken(token);
        if (!authUser) return sendError(res, 401, "Unauthorized");

        const creatorId = await Blog.getCreatorId(id);
        if (creatorId === null) return sendError(res, 404, "Not Found");

        if (creatorId !== authUser.id) return sendError(res, 403, "Forbidden");

        const { title, description, cityId, categoryIds, series } = req.body;

        if (title !== undefined && (typeof title !== 'string' || title.trim().length === 0 || title.length > 128))
            return sendError(res, 400, "Bad Request");

        if (description !== undefined && (typeof description !== 'string' || description.trim().length === 0 || description.length > 1024))
            return sendError(res, 400, "Bad Request");

        if (cityId !== undefined) {
            if (isNaN(Number(cityId))) return sendError(res, 400, "Bad Request");

            const cityValid = await Blog.cityExists(Number(cityId));
            if (!cityValid) return sendError(res, 400, "Bad Request");
        }

        if (categoryIds !== undefined) {
            if (!Array.isArray(categoryIds) || categoryIds.length === 0) return sendError(res, 400, "Bad Request");

            for (const catId of categoryIds) {
                const parseId = Number(catId);
                if (isNaN(parseId) || parseId <= 0) return sendError(res, 400, "Bad Request");

                const exists = await Blog.categoryExists(parseId);
                if (!exists) return sendError(res, 400, "Bad Request");
            }
        }

        // Series: can't change if already set, but can add if not set
        if (series !== undefined) {
            const existingSeries = await Blog.getSeries(id);
            if (existingSeries !== null) // series is already set - cannot change it
                return sendError(res, 403, "Forbidden: May not change the series of a blog once it is set");

            if (typeof series !== 'string' || series.trim().length === 0 || series.length > 64) return sendError(res, 400, "Bad Request");

            const taken = await Blog.seriesExistsByOtherUser(series, authUser.id);
            if (taken) return sendError(res, 403, "Forbidden: Another user has already used this series");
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
        if (isNaN(id)) return sendError(res, 400, "Bad Request");

        const token = req.headers['x-authorization'] as string;
        if (!token) return sendError(res, 401, "Unauthorized");

        const authUser = await getUserFromToken(token);
        if (!authUser) return sendError(res, 401, "Unauthorized");

        const creatorId = await Blog.getCreatorId(id);
        if (creatorId === null) return sendError(res, 404, "Not Found");

        if (creatorId !== authUser.id) return sendError(res, 403, "Forbidden: Only the creator of a blog may delete it");

        const commented = await Blog.hasComments(id);
        if (commented) return sendError(res, 403, "Forbidden: Cannot delete a blog with one or more comments");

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
        if (isNaN(id)) return sendError(res, 400, "Bad Request");

        const user = await getUserById(id);
        if (!user) return sendError(res, 404, "Not Found");

        const series = await Blog.getSeriesByUser(id);
        res.status(200).json(series);
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}
