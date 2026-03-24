import Logger from "../../config/logger";
import {RequestHandler} from "express";
import * as Blog from "../models/blog.model";
import { getUserFromToken } from "../models/user.model";

export const getAllBlogReactions: RequestHandler = async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (isNaN(id)) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }

        const exists = await Blog.blogExists(id);
        if (!exists) {
            res.statusMessage = "Not Found";
            res.status(404).send();
            return;
        }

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
        if (isNaN(id)) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }

        // Blog exists
        const exists = await Blog.blogExists(id);
        if (!exists) {
            res.statusMessage = "Not Found";
            res.status(404).send();
            return;
        }

        // Auth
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

        // Can't react to own blog
        const creatorId = await Blog.getCreatorId(id);
        if (creatorId === authUser.id) {
            res.statusMessage = "Forbidden: Cannot react to a blog you created";
            res.status(403).send();
            return;
        }

        // Validate reaction
        const { reaction } = req.body;
        if (!reaction || !Blog.isValidReaction(reaction)) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }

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
        if (isNaN(id)) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }

        // Blog exists
        const exists = await Blog.blogExists(id);
        if (!exists) {
            res.statusMessage = "Not Found";
            res.status(404).send();
            return;
        }

        // Auth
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

        // Must have an existing reaction to delete
        const existing = await Blog.getUserReaction(id, authUser.id);
        if (!existing) {
            res.statusMessage = "Forbidden: Cannot remove a reaction when one doesn't exist";
            res.status(403).send();
            return;
        }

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
        if (isNaN(id)) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }

        const exists = await Blog.blogExists(id);
        if (!exists) {
            res.statusMessage = "Not Found";
            res.status(404).send();
            return;
        }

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
        if (isNaN(id)) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }

        // Blog exists
        const exists = await Blog.blogExists(id);
        if (!exists) {
            res.statusMessage = "Not Found";
            res.status(404).send();
            return;
        }

        // Auth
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

        const { comment, parentId } = req.body;

        // Validate comment
        if (!comment || typeof comment !== 'string' || comment.trim().length === 0 || comment.length > 512) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }

        // Validate parentId if provided
        if (parentId !== undefined && parentId !== null) {
            const parent = await Blog.getCommentById(Number(parentId));
            if (!parent) {
                res.statusMessage = "Bad Request: Parent comment not found";
                res.status(400).send();
                return;
            }
            if (parent.blog_id !== id) {
                res.statusMessage = "Bad Request: Parent comment does not belong to this blog";
                res.status(400).send();
                return;
            }
            // Parent must not itself be a reply
            if (parent.parent_id !== null) {
                res.statusMessage = "Forbidden: Cannot add comment to a comment that already has a parent";
                res.status(403).send();
                return;
            }
        }

        await Blog.insertComment(id, authUser.id, comment, parentId ?? undefined);
        res.status(201).send();
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}
