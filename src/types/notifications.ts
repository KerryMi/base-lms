export type EmailNotificationType = 'employee_invite' | 'course_assigned';

export interface EmployeeInviteEmailDto {
  type: 'employee_invite';
  to: string;
  username: string;
  temporaryPassword: string;
  portalUrl?: string;
}

export interface CourseAssignedEmailDto {
  type: 'course_assigned';
  to: string;
  recipientName?: string;
  courseTitle: string;
  deadline: string | null;
  portalUrl?: string;
}

export type EmailNotificationPayload =
  | EmployeeInviteEmailDto
  | CourseAssignedEmailDto;

export interface EmailDispatchResult {
  delivered: boolean;
  mode: 'smtp' | 'dev-log' | 'client-fallback';
  message: string;
}
