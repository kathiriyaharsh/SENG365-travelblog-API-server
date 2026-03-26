import Logger from "../../config/logger";
import {RequestHandler} from "express";
import * as Blog from "../models/blog.model";
import { imageFileExists, readImageFile, saveImageFile } from "../services/imageFileHandling"
import { getUserFromToken } from "../models/user.model";
import { sendError } from "../services/errorMessage";

const EXT_TO_MIME: Record<string, string> = {
    'png': 'image/png',
    'jpg': 'image/jpeg',
    'gif': 'image/gif',
};

const MIME_TO_EXT: Record<string, string> = {
    'image/png':  'png',
    'image/jpeg': 'jpg',
    'image/gif':  'gif',
};

export const getBlogImage: RequestHandler = async (req, res): Promise<void> => {
    try {
        const id = Number(req.params.id);
        if (isNaN(id)) return sendError(res, 400, "Bad Request");

        const filename = await Blog.getImage(id);
        if (filename === undefined) return sendError(res, 400, "Not Found"); // blog not found

        if (!filename) return sendError(res, 404, "Not Found"); // blog exists but has no image

        const exist = await imageFileExists(filename);
        if (!exist) return sendError(res, 404, "Not Found");

        const ext = filename.split('.').pop();
        const mimeType = EXT_TO_MIME[ext] || 'image/jpeg';

        const image = await readImageFile(filename);
        res.setHeader('Content-Type', mimeType);
        res.status(200).send(image);
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}

export const setBlogImage: RequestHandler = async (req, res): Promise<void> => {
    try {
        const id = Number(req.params.id);
        if (isNaN(id)) return sendError(res, 400, "Bad Request");

        const token = req.headers['x-authorization'] as string;
        if (!token) return sendError(res, 401, "Unauthorized");

        const authUser = await getUserFromToken(token);
        if (!authUser) return sendError(res, 401, "Unauthorized");

        const creatorId = await Blog.getCreatorId(id);
        if (creatorId === null) return sendError(res, 404, "Not Found");

        if (creatorId !== authUser.id) return sendError(res, 403, "Forbidden: Only the creator of a blog can change the hero image");

        const contentType = req.headers['content-type'];
        const ext = MIME_TO_EXT[contentType];
        if (!ext) return sendError(res, 400, "Bad Request: Invalid image type");

        const imageData = req.body as Buffer;
        if (!imageData || imageData.length === 0) return sendError(res, 400, "Bad Request");

        const existingFilename = await Blog.getImage(id);
        const newFilename = `blog_${id}.${ext}`;

        await saveImageFile(newFilename, imageData);
        await Blog.setImage(id, newFilename);

        if (existingFilename) {
            res.status(200).send(); // updated
        } else {
            res.status(201).send(); // created
        }
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}
