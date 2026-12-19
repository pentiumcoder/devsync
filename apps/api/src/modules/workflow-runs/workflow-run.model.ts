import { runOutcomeSchema } from '@devsync/shared';
import type { InferSchemaType, Types } from 'mongoose';
import mongoose from '../../infrastructure/mongoose.js';

const workflowRunSchema = new mongoose.Schema(
  {
    repositoryId: { type: mongoose.Schema.Types.ObjectId, required: true },
    githubId: { type: Number, required: true },
    workflowName: { type: String, required: true },
    title: { type: String, required: true },
    runNumber: { type: Number, required: true },
    attempt: { type: Number, required: true },
    event: { type: String, required: true },
    status: { type: String, required: true },
    conclusion: String,
    outcome: { type: String, enum: runOutcomeSchema.options, required: true },
    branch: String,
    commitSha: { type: String, required: true },
    actorLogin: String,
    url: { type: String, required: true },
    startedAt: { type: Date, required: true },
    githubUpdatedAt: { type: Date, required: true },
    lastSyncedAt: { type: Date, required: true },
  },
  { timestamps: true },
);
workflowRunSchema.index({ repositoryId: 1, githubId: 1 }, { unique: true });
workflowRunSchema.index({ repositoryId: 1, startedAt: -1, _id: -1 });
workflowRunSchema.index({ repositoryId: 1, outcome: 1, startedAt: -1, _id: -1 });

export type WorkflowRunRecord = InferSchemaType<typeof workflowRunSchema> & { _id: Types.ObjectId };
export const WorkflowRunModel = mongoose.model('WorkflowRun', workflowRunSchema);
