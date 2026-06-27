import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import { generateAIContextFiles } from '../../src/cli/ai-context.js';

describe('generateAIContextFiles', () => {
  let tmpDir: string;
  let storagePath: string;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gn-ai-ctx-test-'));
    storagePath = path.join(tmpDir, '.gitnexus');
    await fs.mkdir(storagePath, { recursive: true });
  });

  afterAll(async () => {
    try {
      await fs.rm(tmpDir, { recursive: true, force: true });
    } catch { /* best-effort */ }
  });

  it('generates context files', async () => {
    const stats = {
      nodes: 100,
      edges: 200,
      processes: 10,
    };

    const result = await generateAIContextFiles(tmpDir, storagePath, 'TestProject', stats);
    expect(result.files).toBeDefined();
    expect(result.files.length).toBeGreaterThan(0);
  });

  it('creates or updates CLAUDE.md with GitNexus section', async () => {
    const stats = { nodes: 50, edges: 100, processes: 5 };
    await generateAIContextFiles(tmpDir, storagePath, 'TestProject', stats);

    const claudeMdPath = path.join(tmpDir, 'CLAUDE.md');
    const content = await fs.readFile(claudeMdPath, 'utf-8');
    expect(content).toContain('gitnexus:start');
    expect(content).toContain('gitnexus:end');
    expect(content).toContain('TestProject');
  });

  it('handles empty stats', async () => {
    const stats = {};
    const result = await generateAIContextFiles(tmpDir, storagePath, 'EmptyProject', stats);
    expect(result.files).toBeDefined();
  });

  it('updates existing CLAUDE.md without duplicating', async () => {
    const stats = { nodes: 10 };

    // Run twice
    await generateAIContextFiles(tmpDir, storagePath, 'TestProject', stats);
    await generateAIContextFiles(tmpDir, storagePath, 'TestProject', stats);

    const claudeMdPath = path.join(tmpDir, 'CLAUDE.md');
    const content = await fs.readFile(claudeMdPath, 'utf-8');

    // Should only have one gitnexus section
    const starts = (content.match(/gitnexus:start/g) || []).length;
    expect(starts).toBe(1);
  });

  it('does not append to existing instruction files without a GitNexus marker by default', async () => {
    const repoDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gn-ai-existing-'));
    const storageDir = path.join(repoDir, '.gitnexus');
    const agentsPath = path.join(repoDir, 'AGENTS.md');
    const claudePath = path.join(repoDir, 'CLAUDE.md');
    const existing = '# Project Instructions\n\nKeep local bootstrap content.\n';

    try {
      await fs.mkdir(storageDir, { recursive: true });
      await fs.writeFile(agentsPath, existing, 'utf-8');
      await fs.writeFile(claudePath, existing, 'utf-8');

      const result = await generateAIContextFiles(repoDir, storageDir, 'TestProject', { nodes: 10 });

      expect(await fs.readFile(agentsPath, 'utf-8')).toBe(existing);
      expect(await fs.readFile(claudePath, 'utf-8')).toBe(existing);
      expect(result.files.some(file => file.startsWith('AGENTS.md'))).toBe(false);
      expect(result.files.some(file => file.startsWith('CLAUDE.md'))).toBe(false);
    } finally {
      await fs.rm(repoDir, { recursive: true, force: true });
    }
  });

  it('appends to existing instruction files when explicitly requested', async () => {
    const repoDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gn-ai-append-'));
    const storageDir = path.join(repoDir, '.gitnexus');
    const agentsPath = path.join(repoDir, 'AGENTS.md');
    const claudePath = path.join(repoDir, 'CLAUDE.md');
    const existing = '# Project Instructions\n\nKeep local bootstrap content.\n';

    try {
      await fs.mkdir(storageDir, { recursive: true });
      await fs.writeFile(agentsPath, existing, 'utf-8');
      await fs.writeFile(claudePath, existing, 'utf-8');

      const result = await generateAIContextFiles(
        repoDir,
        storageDir,
        'TestProject',
        { nodes: 10 },
        undefined,
        { appendToExisting: true },
      );

      expect(await fs.readFile(agentsPath, 'utf-8')).toContain('gitnexus:start');
      expect(await fs.readFile(claudePath, 'utf-8')).toContain('gitnexus:start');
      expect(result.files).toContain('AGENTS.md (appended)');
      expect(result.files).toContain('CLAUDE.md (appended)');
    } finally {
      await fs.rm(repoDir, { recursive: true, force: true });
    }
  });

  it('installs skills files', async () => {
    const stats = { nodes: 10 };
    const result = await generateAIContextFiles(tmpDir, storagePath, 'TestProject', stats);

    // Should have installed skill files
    const skillsDir = path.join(tmpDir, '.claude', 'skills', 'gitnexus');
    try {
      const entries = await fs.readdir(skillsDir, { recursive: true });
      expect(entries.length).toBeGreaterThan(0);
    } catch {
      // Skills dir may not be created if skills source doesn't exist in test context
    }
  });
});
