import type { NextFunction, Request, Response } from 'express';
import type { AdminService } from '../services/admin.service';

export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  public getDashboard = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const dashboard = await this.adminService.getDashboard();
      res.status(200).json(dashboard);
    } catch (error) {
      next(error);
    }
  };
}
