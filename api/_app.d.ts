import type { Express, Request, Response } from 'express';

export declare const apiApp: Express;
export declare function createVercelHandler(
  expectedPath: string
): (req: Request, res: Response) => unknown;

export default apiApp;
