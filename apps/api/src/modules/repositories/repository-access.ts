import type { Types } from 'mongoose';
import { notFound } from '../../http/errors.js';
import type { AuthContext } from '../auth/auth.service.js';
import { RepositoryCollaboratorModel } from './repository-collaborator.model.js';
import { RepositoryModel, type RepositoryRecord } from './repository.model.js';

type Viewer = Pick<AuthContext['user'], 'githubUserId'>;

/**
 * Limits a query to repositories the person may see. Belonging to the organization is
 * not enough for a private one: they must also be able to read it on GitHub.
 * Callers must add the organization, after checking membership.
 */
export async function visibleTo({ githubUserId }: Viewer) {
  if (githubUserId == null) return { isPrivate: false };
  const readable = await RepositoryCollaboratorModel.distinct('repositoryId', {
    githubUserId,
  });
  return { $or: [{ isPrivate: false }, { _id: { $in: readable } }] };
}

/** Finds one repository, and treats one the person may not see as missing. */
export async function findVisibleRepository(
  viewer: Viewer,
  organizationId: Types.ObjectId,
  repositoryId: Types.ObjectId,
): Promise<RepositoryRecord> {
  const repository = await RepositoryModel.findOne({
    $and: [{ _id: repositoryId, organizationId }, await visibleTo(viewer)],
  }).lean();
  if (!repository) throw notFound();
  return repository;
}

export type RepositoryNames = Map<string, string>;

/** Names of the tracked repositories a person may see, by ID. */
export async function trackedRepositoryNames(
  viewer: Viewer,
  organizationId: Types.ObjectId,
): Promise<RepositoryNames> {
  const repositories = await RepositoryModel.find({
    $and: [{ organizationId, isTracked: true }, await visibleTo(viewer)],
  })
    .select('fullName')
    .lean();
  return new Map(repositories.map(({ _id, fullName }) => [_id.toString(), fullName]));
}

/** The repositories to search: one of those visible, or all of them. */
export function repositoryFilter(names: RepositoryNames, repositoryId?: string) {
  const ids = [...names.keys()].filter((id) => !repositoryId || id === repositoryId);
  return { repositoryId: { $in: ids } };
}
