import { SetMetadata } from '@nestjs/common';
import { UserRole } from '@prisma/client';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** The action really manages the company, so it needs an active paid plan. */
export const MANAGEMENT_KEY = 'requiresManagement';
export const RequiresManagement = () => SetMetadata(MANAGEMENT_KEY, true);

export const CURRENT_USER_KEY = 'currentUser';
export const CurrentUser = () => SetMetadata(CURRENT_USER_KEY, true);
