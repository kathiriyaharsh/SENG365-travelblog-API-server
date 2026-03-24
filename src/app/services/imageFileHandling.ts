import Logger from "../../config/logger";
import fs from "mz/fs";
import path from "path";

const imageDir = path.join(__dirname, '../../../storage/images');

const readImageFile = async (filename: string): Promise<Buffer> => {
    try {
        return await fs.readFile(path.join(imageDir, filename));
    } catch (err) {
        Logger.error(err);
        throw err;
    }
};

const imageFileExists = async (filename: string): Promise<boolean> => {
    try {
        return await fs.exists(path.join(imageDir, filename));
    } catch (err) {
        Logger.error(err);
        throw err;
    }
};

const saveImageFile = async (filename: string, data: Buffer): Promise<void> => {
    try {
        await fs.writeFile(path.join(imageDir, filename), data);
    } catch (err) {
        Logger.error(err);
        throw err;
    }
};

export { readImageFile, saveImageFile, imageFileExists };