import argon2 from 'argon2';

export interface PasswordPolicy {
  min_length: number;
  require_uppercase: boolean;
  require_digit: boolean;
  require_special: boolean;
}

export interface PasswordValidationResult {
  valid: boolean;
  reason?: string;
}

export class AuthService {
  async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, { type: argon2.argon2id });
  }

  async verifyPassword(hash: string, password: string): Promise<boolean> {
    return argon2.verify(hash, password);
  }

  validatePasswordPolicy(password: string, policy: PasswordPolicy): PasswordValidationResult {
    if (password.length < policy.min_length) {
      return { valid: false, reason: `Password must be at least ${policy.min_length} characters long` };
    }

    if (policy.require_uppercase && !/[A-Z]/.test(password)) {
      return { valid: false, reason: 'Password must contain at least one uppercase letter' };
    }

    if (policy.require_digit && !/[0-9]/.test(password)) {
      return { valid: false, reason: 'Password must contain at least one digit' };
    }

    if (policy.require_special && !/[^A-Za-z0-9]/.test(password)) {
      return { valid: false, reason: 'Password must contain at least one special character' };
    }

    return { valid: true };
  }

  /**
   * Escape special characters in LDAP filter values per RFC 4515.
   * Prevents LDAP injection when substituting user-supplied values into filters.
   */
  escapeLdapFilter(value: string): string {
    return value
      .replace(/\\/g, '\\5c')
      .replace(/\*/g, '\\2a')
      .replace(/\(/g, '\\28')
      .replace(/\)/g, '\\29')
      .replace(/\0/g, '\\00')
      .replace(/\//g, '\\2f');
  }
}
