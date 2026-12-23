// Password rules — keep in sync with the backend
// (src/backend/app/schemas/user_schema.py: validate_password_strength).
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_BYTES = 72; // bcrypt only uses the first 72 bytes

// Returns an error message, or "" when the password is acceptable.
export function getPasswordError(password) {
  const value = password || "";
  if (value.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters long.`;
  }
  if (new TextEncoder().encode(value).length > PASSWORD_MAX_BYTES) {
    return `Password is too long (maximum ${PASSWORD_MAX_BYTES} bytes).`;
  }
  if (!value.trim()) {
    return "Password cannot be only spaces.";
  }
  return "";
}
