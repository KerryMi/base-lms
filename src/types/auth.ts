import { EmailDispatchResult } from './notifications';

export interface SignUpOwnerDto {
  username: string;
  email: string;
  password: string;
}

export interface SignInDto {
  email: string;
  password: string;
}

export interface CreateEmployeeDto {
  email: string;
  username: string;
  role: 'editor' | 'reader';
  temporaryPassword?: string;
}

export interface CreateEmployeeResult {
  userId: string | null;
  email: string;
  username: string;
  role: 'editor' | 'reader';
  temporaryPassword: string;
  needsEmailConfirmation: boolean;
  emailNotification: EmailDispatchResult;
}

export interface PasswordStrengthChecks {
  minLength: boolean;
  hasUpper: boolean;
  hasLower: boolean;
  hasDigit: boolean;
  hasSpecial: boolean;
}

export interface PasswordValidationResult {
  isValid: boolean;
  checks: PasswordStrengthChecks;
  error: string | null;
}
