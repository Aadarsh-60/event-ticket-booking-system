import type { AdminDashboardData } from '../domain/types';
import type { IAdminRepository } from '../repositories/interfaces';

export class AdminService {
  constructor(private readonly adminRepository: IAdminRepository) {}

  public async getDashboard(): Promise<AdminDashboardData> {
    return this.adminRepository.getDashboardData(new Date().toISOString());
  }
}
