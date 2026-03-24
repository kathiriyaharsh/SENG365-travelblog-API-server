import {RequestHandler} from "express";
import Logger from "../../config/logger";
import * as User from "../models/user.model";
import { imageFileExists, readImageFile, saveImageFile, getUserFromToken, getUserById} from "../models/blog.model";

const getImage: RequestHandler = async (req, res): Promise<void> => {
    try {
        const id = Number(req.params.id);
        if (isNaN(id)) {
            res.statusMessage = "Bad Request";
            res.status(400).send();
            return;
        }

        const filename = await User.getImage(id);
        if (filename === undefined) {
            // user not found
            res.statusMessage = "Not Found";
            res.status(404).send();
            return;
        }
        if (!filename) {
            // user exists but has no image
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

const setImage: RequestHandler = async (req, res): Promise<void> => {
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

        if (authUser.id !== id) {
            res.statusMessage = "Forbidden: Cannot change another user's profile photo";
            res.status(403).send();
            return;
        }

        const user = await getUserById(id);
        if (!user) {
            res.statusMessage = "Not Found";
            res.status(404).send();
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

        const existingFilename = await User.getImage(id);
        const newFilename = `user_${id}.${ext}`;

        await saveImageFile(newFilename, imageData);
        await User.setImage(id, newFilename);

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

const deleteImage: RequestHandler = async (req, res): Promise<void> => {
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

        if (authUser.id !== id) {
            res.statusMessage = "Forbidden: Cannot delete another user's profile photo";
            res.status(403).send();
            return;
        }

        const filename = await User.getImage(id);
        if (filename === undefined) {
            // user not found
            res.statusMessage = "Not Found";
            res.status(404).send();
            return;
        }
        if (!filename) {
            // user has no image
            res.statusMessage = "Not Found";
            res.status(404).send();
            return;
        }

        await User.removeImage(id);
        res.status(200).send();
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}

export {getImage, setImage, deleteImage}
