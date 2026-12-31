/**
 * FsCodexStore — Story codex and RAG vector storage on the filesystem.
 * ENCRYPTION: plaintext — project content; at-rest encryption planned for Phase 2 (P2-1).
 * QNBS-v3: Extracted from fileSystemService.ts.
 */

import type { StoryCodex } from '../../types';
import { logger } from '../logger';
import type { StoredFileRef } from '../storageBackend';
import {
  compressData,
  decompressData,
  retryFs,
  sanitizePathSegment,
  writeTextFileAtomic,
} from './fsCore';
import { FsSettingsStore } from './settingsFsStore';

export class FsCodexStore extends FsSettingsStore {
  // Story Codex — projects/{projectId}/codex/codex.snap

  async saveStoryCodex(codex: StoryCodex): Promise<void> {
    await this.withAuxiliaryWriteOperation(
      async () => {
        const apis = await this.getApis();
        const appDataPath = await this.ensureAppDataPath();
        const safeId = sanitizePathSegment(
          this.resolveAuxiliaryProjectId(codex.projectId, 'codex'),
          'project',
        );
        const codexDir = await apis.join(appDataPath, 'projects', safeId, 'codex');
        if (!(await apis.exists(codexDir))) await apis.mkdir(codexDir, { recursive: true });
        const codexFile = await apis.join(codexDir, 'codex.snap');
        await writeTextFileAtomic(apis, codexFile, compressData(codex));
      },
      codex.projectId,
      () => [codex.projectId, this.resolveAuxiliaryProjectId(codex.projectId, 'codex')],
    );
  }

  async getStoryCodex(projectId: string): Promise<StoryCodex | null> {
    try {
      return await this.getStoryCodexStrict({ projectId });
    } catch (error) {
      logger.error('Failed to load story codex:', error);
      return null;
    }
  }

  /** Null only when there is no codex file; one that cannot be read throws. */
  async getStoryCodexStrict({ projectId }: StoredFileRef): Promise<StoryCodex | null> {
    return this.withLegacyRoutingOperation(async () => {
      const apis = await this.getApis();
      const appDataPath = await this.ensureAppDataPath();
      const safeId = sanitizePathSegment(
        this.resolveAuxiliaryProjectId(projectId, 'codex'),
        'project',
      );
      const codexFile = await apis.join(appDataPath, 'projects', safeId, 'codex', 'codex.snap');
      if (!(await apis.exists(codexFile))) return null;
      const content = await retryFs(() => apis.readTextFile(codexFile));
      const codex = decompressData<StoryCodex | null>(content);
      if (!codex) throw new Error('The codex file holds no codex.');
      return codex;
    });
  }

  async deleteStoryCodex(projectId: string): Promise<void> {
    try {
      await this.withAuxiliaryWriteOperation(
        () => this.deleteStoryCodexStrict(projectId),
        projectId,
        () => [projectId, this.resolveAuxiliaryProjectId(projectId, 'codex')],
      );
    } catch (error) {
      if (this.isProjectWriteAuthorityError(error)) throw error;
      logger.error('Failed to delete story codex:', error);
    }
  }

  protected async deleteStoryCodexStrict(projectId: string): Promise<void> {
    const apis = await this.getApis();
    const appDataPath = await this.ensureAppDataPath();
    const safeId = sanitizePathSegment(
      this.resolveAuxiliaryProjectId(projectId, 'codex'),
      'project',
    );
    const codexFile = await apis.join(appDataPath, 'projects', safeId, 'codex', 'codex.snap');
    if (await apis.exists(codexFile)) await retryFs(() => apis.remove(codexFile));
  }

  // RAG Vectors — projects/{projectId}/codex/vectors.snap

  async saveRagVectors(projectId: string, vectors: unknown[]): Promise<void> {
    await this.withLegacyRoutingOperation(async () => {
      const apis = await this.getApis();
      const appDataPath = await this.ensureAppDataPath();
      // QNBS-v3: vectors.snap has no embedded project provenance, so Codex ownership cannot grant it a legacy fallback route.
      const safeId = sanitizePathSegment(projectId, 'project');
      const codexDir = await apis.join(appDataPath, 'projects', safeId, 'codex');
      if (!(await apis.exists(codexDir))) await apis.mkdir(codexDir, { recursive: true });
      const vectorsFile = await apis.join(codexDir, 'vectors.snap');
      await writeTextFileAtomic(apis, vectorsFile, compressData(vectors));
    }, projectId);
  }

  async getRagVectors(projectId: string): Promise<unknown[]> {
    try {
      return await this.withLegacyRoutingOperation(async () => {
        const apis = await this.getApis();
        const appDataPath = await this.ensureAppDataPath();
        const safeId = sanitizePathSegment(projectId, 'project');
        const vectorsFile = await apis.join(
          appDataPath,
          'projects',
          safeId,
          'codex',
          'vectors.snap',
        );
        if (!(await apis.exists(vectorsFile))) return [];
        const content = await retryFs(() => apis.readTextFile(vectorsFile));
        return decompressData<unknown[]>(content);
      });
    } catch (error) {
      logger.error('Failed to load RAG vectors:', error);
      return [];
    }
  }

  async deleteRagVectors(projectId: string): Promise<void> {
    try {
      await this.withLegacyRoutingOperation(async () => {
        const apis = await this.getApis();
        const appDataPath = await this.ensureAppDataPath();
        const safeId = sanitizePathSegment(projectId, 'project');
        const vectorsFile = await apis.join(
          appDataPath,
          'projects',
          safeId,
          'codex',
          'vectors.snap',
        );
        if (await apis.exists(vectorsFile)) await retryFs(() => apis.remove(vectorsFile));
      }, projectId);
    } catch (error) {
      if (this.isProjectWriteAuthorityError(error)) throw error;
      logger.error('Failed to delete RAG vectors:', error);
    }
  }
}
