/// <reference types="jest" />
import {
  MAX_IMAGE_SIZE_BYTES,
  normalizeUsername,
  validateConfirmPassword,
  validateEmail,
  validateFullName,
  validateImageUpload,
  validatePassword,
  validateUsername,
} from '@/utils/validation';

describe('Validation utilities', () => {
  test('normalizes usernames cleanly', () => {
    expect(normalizeUsername('  @Kirpal_123  ')).toBe('kirpal_123');
    expect(normalizeUsername('@@Alex99')).toBe('alex99');
  });

  test('validates usernames against length and character rules', () => {
    expect(validateUsername('kirpal123')).toBeNull();
    expect(validateUsername('ab')).toMatch(/at least 3/);
    expect(validateUsername('a'.repeat(21))).toMatch(/cannot exceed 20/);
    expect(validateUsername('kirpal-singh')).toMatch(/lowercase letters, numbers, and underscores/);
    expect(validateUsername('')).toMatch(/required/);
  });

  test('validates full name, email, and password rules', () => {
    expect(validateFullName('Kirpal Singh')).toBeNull();
    expect(validateFullName('A')).toMatch(/at least 2/);

    expect(validateEmail('kirpal@connect.app')).toBeNull();
    expect(validateEmail('bad-email')).toMatch(/valid email/);

    expect(validatePassword('Connect123')).toBeNull();
    expect(validatePassword('short1')).toMatch(/at least 8/);
    expect(validatePassword('onlyletters')).toMatch(/letter and one number/);

    expect(validateConfirmPassword('Connect123', 'Connect123')).toBeNull();
    expect(validateConfirmPassword('Connect123', 'Mismatch1')).toMatch(/do not match/);
  });

  test('validates image upload size and supported MIME/extensions', () => {
    expect(
      validateImageUpload({ fileSize: 1024 * 500, mimeType: 'image/jpeg' })
    ).toBeNull();
    expect(
      validateImageUpload({ fileSize: MAX_IMAGE_SIZE_BYTES + 1, mimeType: 'image/png' })
    ).toMatch(/under 5 MB/);
    expect(
      validateImageUpload({ fileSize: 1024, mimeType: 'image/gif' })
    ).toMatch(/Only JPG, PNG, and WEBP/);
    expect(
      validateImageUpload({ uri: 'file:///tmp/photo.webp' })
    ).toBeNull();
    expect(
      validateImageUpload({ uri: 'file:///tmp/script.svg' })
    ).toMatch(/Only JPG, PNG, and WEBP/);
  });
});
