import { z } from 'zod';

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Enter a valid email address').max(254));

const displayNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter your name')
  .max(80, 'Use 80 characters or fewer');

const newPasswordSchema = z
  .string()
  .min(12, 'Use at least 12 characters')
  .max(128, 'Use 128 characters or fewer');

const existingPasswordSchema = z.string().min(1, 'Enter your password').max(128);

export const registerSchema = z.object({
  displayName: displayNameSchema,
  email: emailSchema,
  password: newPasswordSchema,
});

export const loginSchema = z.object({ email: emailSchema, password: existingPasswordSchema });

export const updateProfileSchema = z.object({ displayName: displayNameSchema });

export const changePasswordSchema = z.object({
  currentPassword: existingPasswordSchema,
  newPassword: newPasswordSchema,
});

export const userSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  email: z.string(),
  /** Set once the user has proved which GitHub account is theirs. */
  githubLogin: z.string().nullable(),
});
export const userResponseSchema = z.object({ user: userSchema });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type User = z.infer<typeof userSchema>;
