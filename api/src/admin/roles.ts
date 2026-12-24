// Who may do what in the admin panel
import { SetMetadata } from '@nestjs/common';

export const ROLES = ['support', 'manager', 'owner'] as const; // each one may do everything the ones before may
export type Role = typeof ROLES[number];
export const ROLE = 'admin role';

// The lowest role that may use a route. A route without it is open to owners only
export const Needs = (role: Role) => SetMetadata(ROLE, role);
export const reaches = (role: string, needed: Role) => ROLES.indexOf(role as Role) >= ROLES.indexOf(needed);
