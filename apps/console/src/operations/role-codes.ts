import type { SystemRole } from '@wayfare/contracts';

/** Whether a role's code is `role`. Codes are open strings (an admin's own roles), so as strings. */
export const isRole = (code: string, role: SystemRole): boolean => code === String(role);
