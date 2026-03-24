import Logger from "../../config/logger";
import {RequestHandler} from "express";
import * as Blog from "../models/blog.model";
import { imageFileExists, readImageFile, saveImageFile } from "../services/imageFileHandling"
import { getUserFromToken } from "../models/user.model";

export const getBlogImage: RequestHandler = async (req, res): Promise<void> => {
    try {
        const id = Number(req.params.id);
        if (isNaN(id)) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }

        const filename = await Blog.getImage(id);
        if (filename === undefined) {
            // blog not found
            res.statusMessage = "Not Found";
            res.status(404).send();
            return;
        }
        if (!filename) {
            // blog exists but has no image
            res.statusMessage = "Not Found";
            res.status(404).send();
            return;
        }

        const exist = await imageFileExists(filename);
        if (!exist) {
            res.statusMessage = "Not Found";
            res.status(404).send();
            return;
        }

        const ext = filename.split('.').pop();
        const mimeMap: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif' };
        const mimeType = mimeMap[ext] || 'image/jpeg';

        const image = await readImageFile(filename);
        res.setHeader('Content-Type', mimeType);
        res.status(200).send(image);
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}

const MIME_TO_EXT: Record<string, string> = {
    'image/png':  'png',
    'image/jpeg': 'jpg',
    'image/gif':  'gif',
};

export const setBlogImage: RequestHandler = async (req, res): Promise<void> => {
    try {
        const id = Number(req.params.id);
        if (isNaN(id)) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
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

        // Check blog exists
        const creatorId = await Blog.getCreatorId(id);
        if (creatorId === null) {
            res.statusMessage = "Not Found";
            res.status(404).send();
            return;
        }
        if (creatorId !== authUser.id) {
            res.statusMessage = "Forbidden: Only the creator of a blog can change the hero image";
            res.status(403).send();
            return;
        }

        // Validate content type
        const contentType = req.headers['content-type'];
        const ext = MIME_TO_EXT[contentType];
        if (!ext) {
            res.statusMessage = "Bad Request: Invalid image type";
            res.status(400).send();
            return;
        }

        const imageData = req.body as Buffer;
        if (!imageData || imageData.length === 0) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }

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
