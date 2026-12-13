export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'] as const;
export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
] as const;

const USERNAME_REGEX = /^[a-z0-9_]{3,20}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function validateUsername(raw: string): string | null {
  const username = normalizeUsername(raw);
  if (!username) {
    return 'Username is required.';
  }
  if (username.length < 3) {
    return 'Username must be at least 3 characters.';
  }
  if (username.length > 20) {
    return 'Username cannot exceed 20 characters.';
  }
  if (!USERNAME_REGEX.test(username)) {
    return 'Use only lowercase letters, numbers, and underscores.';
  }
  return null;
}

export function validateFullName(raw: string): string | null {
  const name = raw.trim();
  if (!name) {
    return 'Full name is required.';
  }
  if (name.length < 2) {
    return 'Full name must be at least 2 characters.';
  }
  if (name.length > 60) {
    return 'Full name cannot exceed 60 characters.';
  }
  return null;
}

export function validateEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  if (!email) {
    return 'Email address is required.';
  }
  if (!EMAIL_REGEX.test(email)) {
    return 'Please enter a valid email address.';
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (!password) {
    return 'Password is required.';
  }
  if (password.length < 8) {
    return 'Password must be at least 8 characters.';
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}

export function validateConfirmPassword(password: string, confirmPassword: string): string | null {
  if (!confirmPassword) {
    return 'Please confirm your password.';
  }
  if (password !== confirmPassword) {
    return 'Passwords do not match.';
  }
  return null;
}

export interface ImageValidationInput {
  fileSize?: number | null;
  mimeType?: string | null;
  uri?: string | null;
}

export function validateImageUpload(input: ImageValidationInput): string | null {
  if (input.fileSize != null && input.fileSize > MAX_IMAGE_SIZE_BYTES) {
    return 'Image is too large. Please choose an image under 5 MB.';
  }

  if (input.mimeType) {
    const normalizedMime = input.mimeType.toLowerCase();
    if (!(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(normalizedMime)) {
      return 'Only JPG, PNG, and WEBP images are supported.';
    }
  } else if (input.uri) {
    const cleanUri = input.uri.split('?')[0].toLowerCase();
    const ext = cleanUri.split('.').pop() ?? '';
    if (!(ALLOWED_IMAGE_EXTENSIONS as readonly string[]).includes(ext)) {
      return 'Only JPG, PNG, and WEBP images are supported.';
    }
  }

  return null;
}
