import type { ApplicationStage } from '@/features/students/types';

export type ApplicationEvent = {
  id: string;
  applicationId: string;
  stage: ApplicationStage;
  note: string | null;
  actorId: string;
  createdAt: string;
};

export type Application = {
  id: string;
  reference: string;
  studentId: string;
  programId: string;
  stage: ApplicationStage;
  submittedAt: string | null;
  decidedAt: string | null;
  timeline: ApplicationEvent[];
};
