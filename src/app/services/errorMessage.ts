
// Helper method for sending response message and code.
export const sendError = (res: any, code: number, message: string)=> {
    res.statusMessage = message;
    return res.status(code).send();
}