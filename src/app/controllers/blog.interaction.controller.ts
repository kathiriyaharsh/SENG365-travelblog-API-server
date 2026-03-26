import Logger from "../../config/logger";
import {RequestHandler} from "express";
import * as Blog from "../models/blog.model";
import { getUserFromToken } from "../models/user.model";
import {sendError} from "../services/errorMessage";

export const getAllBlogReactions: RequestHandler = async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (isNaN(id)) return sendError(res, 400, "Bad Request");

        const exists = await Blog.blogExists(id);
        if (!exists) return sendError(res, 404, "Not Found");

        const reactions = await Blog.getAllReactions(id);
        res.status(200).json(reactions);
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}

export const reactToBlog: RequestHandler = async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (isNaN(id)) return sendError(res, 400, "Bad Request");

        const exists = await Blog.blogExists(id);
        if (!exists) return sendError(res, 404, "Not Found");

        const token = req.headers['x-authorization'] as string;
        if (!token) return sendError(res, 401, "Unauthorized");

        const authUser = await getUserFromToken(token);
        if (!authUser) return sendError(res, 401, "Unauthorized");

        const creatorId = await Blog.getCreatorId(id);
        if (creatorId === authUser.id)
            return sendError(res, 403, "Forbidden: Cannot react to a blog you created");

        const { reaction } = req.body;
        if (!reaction || !Blog.isValidReaction(reaction)) return sendError(res, 400, "Bad Request");

        await Blog.addReaction(id, authUser.id, reaction);
        res.status(200).send();
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}

export const deleteReactionFromBlog: RequestHandler = async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (isNaN(id)) return sendError(res, 400, "Bad Request");

        const exists = await Blog.blogExists(id);
        if (!exists) return sendError(res, 404, "Not Found");

        const token = req.headers['x-authorization'] as string;
        if (!token) return sendError(res, 401, "Unauthorized");

        const authUser = await getUserFromToken(token);
        if (!authUser) return sendError(res, 401, "Unauthorized");

        // Must have an existing reaction to delete
        const existing = await Blog.getUserReaction(id, authUser.id);
        if (!existing) return sendError(res, 403, "Forbidden: Cannot remove a reaction when one doesn't exist");

        await Blog.deleteReaction(id, authUser.id);
        res.status(200).send();
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}

export const getAllBlogComments: RequestHandler = async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (isNaN(id)) return sendError(res, 400, "Bad Request");

        const exists = await Blog.blogExists(id);
        if (!exists) return sendError(res, 404, "Not Found");

        const comments = await Blog.getAllComments(id);
        res.status(200).json(comments);
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}

export const addCommentToBlog: RequestHandler = async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (isNaN(id)) return sendError(res, 400, "Bad Request");

        const exists = await Blog.blogExists(id);
        if (!exists) return sendError(res, 404, "Not Found");

        const token = req.headers['x-authorization'] as string;
        if (!token) return sendError(res, 401, "Unauthorized");

        const authUser = await getUserFromToken(token);
        if (!authUser) return sendError(res, 401, "Unauthorized");

        const { comment, parentId } = req.body;

        if (!comment || typeof comment !== 'string' || comment.trim().length === 0 || comment.length > 512) 
            return sendError(res, 400, "Bad Request");

        if (parentId !== undefined && parentId !== null) {
            const parent = await Blog.getCommentById(Number(parentId));
            if (!parent) return sendError(res, 400, "Bad Request: Parent comment not found");
            
            if (parent.blog_id !== id)
                return sendError(res, 400, "Bad Request: Parent comment does not belong to this blog");

            // Parent must not itself be a reply
            if (parent.parent_id !== null)
                return sendError(res, 403, "Forbidden: Cannot add comment to a comment that already has a parent");
        }

        await Blog.insertComment(id, authUser.id, comment, parentId ?? undefined);
        res.status(201).send();
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}
