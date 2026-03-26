import {RequestHandler} from "express";
import Logger from "../../config/logger";
import * as User from "../models/user.model";
import { hash, compare } from "../services/passwords";
import { validate } from "../services/validator";
import randToken from "rand-token";
import {sendError} from "../services/errorMessage";

const registerSchema = {
    type: 'object',
    properties: {
        email: { type: 'string', format: 'email', minLength: 1, maxLength: 256 },
        firstName: { type: 'string', minLength: 1, maxLength: 64 },
        lastName: { type: 'string', minLength: 1, maxLength: 64 },
        password: { type: 'string', format: 'password', minLength: 6, maxLength: 64 },
    },
    required: ['firstName', 'lastName', 'email', 'password']
};

const loginSchema = {
    type: 'object',
    properties: {
        email: { type: 'string', format: 'email', minLength: 1, maxLength: 256 },
        password: { type: 'string', format: 'password', minLength: 6, maxLength: 64 },
    },
    required: ['email', 'password']
};

const updateSchema = {
    type: 'object',
    properties: {
        firstName: { type: 'string', minLength: 1, maxLength: 64 },
        lastName: { type: 'string', minLength: 1, maxLength: 64 },
        email: { type: 'string', format: 'email', minLength: 1, maxLength: 256 },
        password: { type: 'string', format: 'password', minLength: 6, maxLength: 64 },
        currentPassword: { type: 'string', format: 'password', minLength: 6, maxLength: 64 },
    },
};

const register: RequestHandler = async (req, res): Promise<void> => {
    try {
        const valid = await validate(registerSchema, req.body);
        if (valid !== true) return sendError(res, 400, "Bad Request: " + valid);

        const { firstName, lastName, email, password } = req.body;

        const taken = await User.emailInUse(email);
        if (taken) return sendError(res, 403, "Forbidden: Email already in use");

        const hashedPassword = await hash(password);
        const userId = await User.insertUser(email, firstName, lastName, hashedPassword);
        res.status(201).json({ userId });
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}

const login: RequestHandler = async (req, res): Promise<void> => {
    try {
        const valid = await validate(loginSchema, req.body);
        if (valid !== true) return sendError(res, 400, "Bad Request: " + valid);

        const { email, password } = req.body;

        const user = await User.getUserByEmail(email);
        if (!user) return sendError(res, 401, "Unauthorized: Incorrect email");

        const passwordMatch = await compare(password, user.password);
        if (!passwordMatch) return sendError(res, 401, "Unauthorized: Incorrect password");

        const token = randToken.generate(32);
        await User.setAuthToken(user.id, token);
        res.status(200).json({ userId: user.id, token });
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}

const logout: RequestHandler = async (req, res): Promise<void> => {
    try {
        const token = req.headers['x-authorization'] as string;
        if (!token) return sendError(res, 401, "Unauthorized: No authorization");

        const user = await User.getUserFromToken(token);
        if (!user) return sendError(res, 401, "Unauthorized: Cannot log out if you are not authenticated");

        await User.clearAuthToken(user.id);
        res.status(200).send();
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}

const view: RequestHandler = async (req, res): Promise<void> => {
    try {
        const id = Number(req.params.id);
        if (isNaN(id)) return sendError(res, 400, "Bad Request");

        const user = await User.getUserById(id);
        if (!user) return sendError(res, 404, "Not Found");

        const token = req.headers['x-authorization'] as string;
        const authUser = token ? await User.getUserFromToken(token) : null;
        const isSelf = authUser && authUser.id === user.id;

        const response: any = {
            firstName: user.first_name,
            lastName: user.last_name,
        };
        if (isSelf) {
            response.email = user.email;
        }

        res.status(200).json(response);
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}

const update: RequestHandler = async (req, res): Promise<void> => {
    try {
        const id = Number(req.params.id);
        if (isNaN(id)) return sendError(res, 400, "Bad Request");

        const token = req.headers['x-authorization'] as string;
        if (!token) return sendError(res, 401, "Unauthorized");

        const authUser = await User.getUserFromToken(token);
        if (!authUser) return sendError(res, 401, "Unauthorized: Invalid authorization token");

        if (authUser.id !== id) return sendError(res, 403, "Forbidden: Cannot edit another user's information");

        const targetUser = await User.getUserById(id);
        if (!targetUser) return sendError(res, 404, "Not Found");

        const valid = await validate(updateSchema, req.body);
        if (valid !== true) return sendError(res, 400, "Bad Request: " + valid);

        const { firstName, lastName, email, password, currentPassword } = req.body;

        if (firstName === undefined && lastName === undefined && email === undefined && password === undefined)
            return sendError(res, 400, "Bad Request: No fields provided");

        if (email !== undefined) {
            const taken = await User.emailInUse(email, id);
            if (taken) return sendError(res, 403, "Forbidden: Email already in use");
        }

        if (password !== undefined || currentPassword !== undefined) {
            if (password === undefined || currentPassword === undefined)
                return sendError(res, 400, "Bad Request: Both password and currentPassword required");

            const passwordMatch = await compare(currentPassword, targetUser.password);
            if (!passwordMatch) return sendError(res, 401, "Unauthorized: Incorrect current password");

            if (password === currentPassword)
                return sendError(res, 403, "Forbidden: New password must differ from current password");
        }

        const updateFields: any = {};
        if (firstName !== undefined) updateFields.firstName = firstName;
        if (lastName !== undefined) updateFields.lastName = lastName;
        if (email !== undefined) updateFields.email = email;
        if (password !== undefined) updateFields.password = await hash(password);

        await User.updateUser(id, updateFields);
        res.status(200).send();
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}

export {register, login, logout, view, update}
