import {RequestHandler} from "express";
import Logger from "../../config/logger";
import * as User from "../models/user.model";
import { imageFileExists, readImageFile, saveImageFile } from "../services/imageFileHandling"
import {sendError} from "../services/errorMessage";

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

const getImage: RequestHandler = async (req, res): Promise<void> => {
    try {
        const id = Number(req.params.id);
        if (isNaN(id)) return sendError(res, 400, "Bad Request");

        const filename = await User.getImage(id);
        if (filename === undefined) return sendError(res, 404, "Not Found"); // user not found

        if (!filename) return sendError(res, 404, "Not Found"); // user exists but has no image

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

const setImage: RequestHandler = async (req, res): Promise<void> => {
    try {
        const id = Number(req.params.id);
        if (isNaN(id)) return sendError(res, 400, "Bad Request");

        const token = req.headers['x-authorization'] as string;
        if (!token) return sendError(res, 401, "Unauthorized");

        const authUser = await User.getUserFromToken(token);
        if (!authUser) return sendError(res, 401, "Unauthorized");

        if (authUser.id !== id) return sendError(res, 403, "Forbidden: Cannot change another user's profile photo");

        const user = await User.getUserById(id);
        if (!user) return sendError(res, 404, "Not Found");

        const contentType = req.headers['content-type'];
        const ext = MIME_TO_EXT[contentType];
        if (!ext) return sendError(res, 400, "Bad Request: Invalid image type");

        const imageData = req.body as Buffer;
        if (!imageData || imageData.length === 0) return sendError(res, 400, "Bad Request");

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
        if (isNaN(id)) return sendError(res, 400, "Bad Request");

        const token = req.headers['x-authorization'] as string;
        if (!token) return sendError(res, 401, "Unauthorized");

        const authUser = await User.getUserFromToken(token);
        if (!authUser) return sendError(res, 401, "Unauthorized");

        if (authUser.id !== id) return sendError(res, 403, "Forbidden: Cannot delete another user's profile photo");

        const filename = await User.getImage(id);
        if (filename === undefined) return sendError(res, 404, "Not Found"); // user not found

        if (!filename) return sendError(res, 404, "Not Found"); // user has no image


        await User.removeImage(id);
        res.status(200).send();
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}

export {getImage, setImage, deleteImage}
