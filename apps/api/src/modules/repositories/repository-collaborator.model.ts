import mongoose from '../../infrastructure/mongoose.js';

/** Who can read a private repository on GitHub. Public repositories have no entries. */
const repositoryCollaboratorSchema = new mongoose.Schema({
  repositoryId: { type: mongoose.Schema.Types.ObjectId, required: true },
  githubUserId: { type: Number, required: true },
});
repositoryCollaboratorSchema.index({ githubUserId: 1, repositoryId: 1 }, { unique: true });
repositoryCollaboratorSchema.index({ repositoryId: 1 });

export const RepositoryCollaboratorModel = mongoose.model(
  'RepositoryCollaborator',
  repositoryCollaboratorSchema,
);
