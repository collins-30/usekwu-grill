import { Role } from '../generated/prisma/enums.js';

// Single source of truth: the Prisma `Role` enum in prisma/schema.prisma.
export { Role };

/** All roles: CUSTOMER, MANAGER, KITCHEN, DISPATCHER, RIDER */
export const ROLES = Object.values(Role);

/** Role given to every new sign-up. Staff roles are granted with `npm run set-role`. */
export const DEFAULT_ROLE: Role = Role.CUSTOMER;
