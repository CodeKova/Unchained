import type { SubIndexProvider } from '../ports.js';
import { archiveHistProvider, ARCHIVE_HIST_ID } from './archive-hist.js';
import { codeImpactProvider, CODE_IMPACT_ID } from './code-impact.js';
import {
  createNotesAdrsProvider,
  notesAdrsProvider,
  type NotesAdrsProviderOptions,
} from './notes-adrs.js';
import { roadmapQueueProvider, ROADMAP_QUEUE_ID } from './roadmap-queue.js';
import {
  createSpecsLivingProvider,
  specsLivingProvider,
  type SpecsLivingProviderOptions,
} from './specs-living.js';
import {
  createStepsCatalogProvider,
  stepsCatalogProvider,
  type StepsCatalogProviderOptions,
} from './steps-catalog.js';

export {
  archiveHistProvider,
  ARCHIVE_HIST_ID,
  codeImpactProvider,
  CODE_IMPACT_ID,
  createNotesAdrsProvider,
  createSpecsLivingProvider,
  createStepsCatalogProvider,
  notesAdrsProvider,
  roadmapQueueProvider,
  ROADMAP_QUEUE_ID,
  specsLivingProvider,
  stepsCatalogProvider,
};
export type {
  NotesAdrsProviderOptions,
  SpecsLivingProviderOptions,
  StepsCatalogProviderOptions,
};

export interface DefaultMemoryProvidersOptions {
  specsDir?: string;
  canonicalDir?: string;
}

/**
 * Returns all 6 default federated sub-index providers in deterministic order.
 */
export function createDefaultMemoryProviders(
  options: DefaultMemoryProvidersOptions = {},
): SubIndexProvider[] {
  const specs =
    options.specsDir !== undefined
      ? createSpecsLivingProvider({ specsDir: options.specsDir })
      : specsLivingProvider;
  const notes =
    options.canonicalDir !== undefined
      ? createNotesAdrsProvider({ canonicalDir: options.canonicalDir })
      : notesAdrsProvider;
  const steps =
    options.specsDir !== undefined
      ? createStepsCatalogProvider({ specsDir: options.specsDir })
      : stepsCatalogProvider;

  return [
    specs,
    notes,
    steps,
    roadmapQueueProvider,
    codeImpactProvider,
    archiveHistProvider,
  ];
}

export const DEFAULT_MEMORY_PROVIDERS: readonly SubIndexProvider[] =
  createDefaultMemoryProviders();
