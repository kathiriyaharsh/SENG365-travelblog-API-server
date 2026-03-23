import {RequestHandler} from "express";
import Logger from "../../config/logger";
import * as User from "../models/user.model";
import { hash, compare } from "../services/passwords";
import { validate } from "../services/validator";
import { getUserFromToken, getUserById } from "../models/blog.model";
import randToken from "rand-token";

const registerSchema = {
    type: 'object',
    properties: {
        email:     { type: 'string', format: 'email', minLength: 1, maxLength: 256 },
        firstName: { type: 'string', minLength: 1, maxLength: 64 },
        lastName:  { type: 'string', minLength: 1, maxLength: 64 },
        password:  { type: 'string', format: 'password', minLength: 6, maxLength: 64 },
    },
    required: ['firstName', 'lastName', 'email', 'password']
};

const loginSchema = {
    type: 'object',
    properties: {
        email:    { type: 'string', format: 'email', minLength: 1, maxLength: 256 },
        password: { type: 'string', format: 'password', minLength: 6, maxLength: 64 },
    },
    required: ['email', 'password']
};

const updateSchema = {
    type: 'object',
    properties: {
        firstName:       { type: 'string', minLength: 1, maxLength: 64 },
        lastName:        { type: 'string', minLength: 1, maxLength: 64 },
        email:           { type: 'string', format: 'email', minLength: 1, maxLength: 256 },
        password:        { type: 'string', format: 'password', minLength: 6, maxLength: 64 },
        currentPassword: { type: 'string', format: 'password', minLength: 6, maxLength: 64 },
    },
};

const register: RequestHandler = async (req, res): Promise<void> => {
    try {
        const valid = await validate(registerSchema, req.body);
        if (valid !== true) {
            res.statusMessage = "Bad Request: " + valid;
            res.status(400).send();
            return;
        }

        const { firstName, lastName, email, password } = req.body;

        const taken = await User.emailInUse(email);
        if (taken) {
            res.statusMessage = "Forbidden: Email already in use";
            res.status(403).send();
            return;
        }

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
        if (valid !== true) {
            res.statusMessage = "Bad Request: " + valid;
            res.status(400).send();
            return;
        }

        const { email, password } = req.body;

        const user = await User.getUserByEmail(email);
        if (!user) {
            res.statusMessage = "Unauthorized: Incorrect email";
            res.status(401).send();
            return;
        }

        const passwordMatch = await compare(password, user.password);
        if (!passwordMatch) {
            res.statusMessage = "Unauthorized: Incorrect password";
            res.status(401).send();
            return;
        }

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
        if (!token) {
            res.statusMessage = "Unauthorized: No authorization";
            res.status(401).send();
            return;
        }

        const user = await getUserFromToken(token);
        if (!user) {
            res.statusMessage = "Unauthorized: Cannot log out if you are not authenticated";
            res.status(401).send();
            return;
        }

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

        const token = req.headers['x-authorization'] as string;
        const authUser = token ? await getUserFromToken(token) : null;
        const isSelf = authUser && authUser.id === user.id;

        const response: any = {
            firstName: user.first_name,
            lastName:  user.last_name,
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
            res.statusMessage = "Unauthorized: Invalid authorization token";
            res.status(401).send();
            return;
        }
        if (authUser.id !== id) {
            res.statusMessage = "Forbidden: Cannot edit another user's information";
            res.status(403).send();
            return;
        }

        const targetUser = await getUserById(id);
        if (!targetUser) {
            res.statusMessage = "Not Found";
            res.status(404).send();
            return;
        }

        const valid = await validate(updateSchema, req.body);
        if (valid !== true) {
            res.statusMessage = "Bad Request: " + valid;
            res.status(400).send();
            return;
        }

        const { firstName, lastName, email, password, currentPassword } = req.body;

        if (firstName === undefined && lastName === undefined && email === undefined && password === undefined) {
            res.statusMessage = "Bad Request: No fields provided";
            res.status(400).send();
            return;
        }

        if (email !== undefined) {
            const taken = await User.emailInUse(email, id);
            if (taken) {
                res.statusMessage = "Forbidden: Email already in use";
                res.status(403).send();
                return;
            }
        }

        if (password !== undefined || currentPassword !== undefined) {
            if (password === undefined || currentPassword === undefined) {
                res.statusMessage = "Bad Request: Both password and currentPassword required";
                res.status(400).send();
                return;
            }

            const passwordMatch = await compare(currentPassword, targetUser.password);
            if (!passwordMatch) {
                res.statusMessage = "Unauthorized: Incorrect current password";
                res.status(401).send();
                return;
            }

            if (password === currentPassword) {
                res.statusMessage = "Forbidden: New password must differ from current password";
                res.status(403).send();
                return;
            }
        }

        const updateFields: any = {};
        if (firstName !== undefined) updateFields.firstName = firstName;
        if (lastName !== undefined)  updateFields.lastName  = lastName;
        if (email !== undefined)     updateFields.email     = email;
        if (password !== undefined)  updateFields.password  = await hash(password);

        await User.updateUser(id, updateFields);
        res.status(200).send();
    } catch (error) {
        Logger.error(error);
        res.statusMessage = "Internal Server Error";
        res.status(500).send();
    }
}

export {register, login, logout, view, update}
