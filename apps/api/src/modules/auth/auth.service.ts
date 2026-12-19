import type {
  ChangePasswordInput,
  LoginInput,
  RegisterInput,
  UpdateProfileInput,
  User,
} from '@devsync/shared';
import { hash, verify } from '@node-rs/argon2';
import type { Types } from 'mongoose';
import { AppError } from '../../http/errors.js';
import { createSecretToken, hashToken } from '../../http/secret-token.js';
import { isDuplicateKeyError } from '../../infrastructure/mongoose.js';
import { SessionModel } from './session.model.js';
import { UserModel, type UserRecord } from './user.model.js';

export const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

export interface AuthContext {
  user: Pick<UserRecord, '_id' | 'displayName' | 'email' | 'githubUserId' | 'githubLogin'>;
  sessionId: Types.ObjectId;
}

interface SignedIn {
  user: User;
  token: string;
}

// Checked when an email is unknown, so that login takes as long as for a real account.
const placeholderHash = hash(createSecretToken());

export function toUser(user: AuthContext['user']): User {
  return {
    id: user._id.toString(),
    displayName: user.displayName,
    email: user.email,
    githubLogin: user.githubLogin ?? null,
  };
}

export async function register(input: RegisterInput): Promise<SignedIn> {
  const passwordHash = await hash(input.password);
  try {
    const user = await UserModel.create({
      displayName: input.displayName,
      email: input.email,
      passwordHash,
    });
    return { user: toUser(user), token: await createSession(user._id) };
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    const message = 'An account with this email already exists.';
    throw new AppError(409, 'EMAIL_TAKEN', message, [{ path: 'email', message }]);
  }
}

export async function login({ email, password }: LoginInput): Promise<SignedIn> {
  const user = await UserModel.findOne({ email }).select('+passwordHash').lean();
  const matches = await verify(user?.passwordHash ?? (await placeholderHash), password);
  if (!user || !matches) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'The email or password is incorrect.');
  }
  return { user: toUser(user), token: await createSession(user._id) };
}

async function createSession(userId: Types.ObjectId): Promise<string> {
  const token = createSecretToken();
  await SessionModel.create({
    tokenHash: hashToken(token),
    userId,
    expiresAt: new Date(Date.now() + SESSION_LIFETIME_MS),
  });
  return token;
}

export async function findSession(token: string): Promise<AuthContext | null> {
  const session = await SessionModel.findOne({
    tokenHash: hashToken(token),
    expiresAt: { $gt: new Date() },
  }).lean();
  if (!session) return null;
  const user = await UserModel.findById(session.userId).lean();
  return user && { user, sessionId: session._id };
}

export async function logout(token: string): Promise<void> {
  await SessionModel.deleteOne({ tokenHash: hashToken(token) });
}

export async function updateProfile(
  { user }: AuthContext,
  { displayName }: UpdateProfileInput,
): Promise<User> {
  await UserModel.updateOne({ _id: user._id }, { displayName });
  return toUser({ ...user, displayName });
}

/** Signs out every other session, in case the old password was known to someone else. */
export async function changePassword(
  { user, sessionId }: AuthContext,
  { currentPassword, newPassword }: ChangePasswordInput,
): Promise<void> {
  const record = await UserModel.findById(user._id).select('+passwordHash').lean();
  if (!record || !(await verify(record.passwordHash, currentPassword))) {
    const message = 'Your current password is incorrect.';
    throw new AppError(400, 'WRONG_PASSWORD', message, [{ path: 'currentPassword', message }]);
  }
  await UserModel.updateOne({ _id: user._id }, { passwordHash: await hash(newPassword) });
  await SessionModel.deleteMany({ userId: user._id, _id: { $ne: sessionId } });
}
