import { describe, it, expect, beforeAll, vi } from 'vitest';
import { LocalBackend } from '../../src/mcp/local/local-backend.js';
import { listRegisteredRepos } from '../../src/storage/repo-manager.js';
import { withTestLbugDB, type FTSIndexDef } from '../helpers/test-indexed-db.js';

vi.mock('../../src/storage/repo-manager.js', () => ({
  listRegisteredRepos: vi.fn().mockResolvedValue([]),
  cleanupOldKuzuFiles: vi.fn().mockResolvedValue({ found: false, needsReindex: false }),
}));

const CLASS_AGGREGATION_SEED = [
  `CREATE (f:File {id: 'file:model.py', name: 'model.py', filePath: 'src/model.py', content: 'model module'})`,
  `CREATE (f:File {id: 'file:train.py', name: 'train.py', filePath: 'src/train.py', content: 'training module'})`,
  `CREATE (c:Class {id: 'class:ToyModel', name: 'ToyModel', filePath: 'src/model.py', startLine: 1, endLine: 40, isExported: true, content: 'class ToyModel', description: 'Toy model class'})`,
  `CREATE (m:Method {id: 'method:ToyModel.forward', name: 'forward', filePath: 'src/model.py', startLine: 10, endLine: 20, isExported: false, content: 'def forward(self, values): ...', description: 'model forward'})`,
  `CREATE (m:Method {id: 'method:ToyModel.encode', name: 'encode', filePath: 'src/model.py', startLine: 22, endLine: 30, isExported: false, content: 'def encode(self, values): ...', description: 'encoder helper'})`,
  `CREATE (fn:Function {id: 'func:train_step', name: 'train_step', filePath: 'src/train.py', startLine: 1, endLine: 10, isExported: true, content: 'def train_step(): ...', description: 'training step'})`,
  `CREATE (fn:Function {id: 'func:normalize', name: 'normalize', filePath: 'src/model.py', startLine: 32, endLine: 38, isExported: false, content: 'def normalize(values): ...', description: 'normalization helper'})`,
  `CREATE (p:Process {id: 'proc:model-flow', label: 'ModelFlow', heuristicLabel: 'Training Through Model', processType: 'intra_community', stepCount: 4, communities: ['model'], entryPointId: 'func:train_step', terminalId: 'func:normalize'})`,
  `MATCH (c:Class), (m:Method) WHERE c.id = 'class:ToyModel' AND m.id = 'method:ToyModel.forward'
   CREATE (c)-[:CodeRelation {type: 'HAS_METHOD', confidence: 1.0, reason: '', step: 0}]->(m)`,
  `MATCH (c:Class), (m:Method) WHERE c.id = 'class:ToyModel' AND m.id = 'method:ToyModel.encode'
   CREATE (c)-[:CodeRelation {type: 'HAS_METHOD', confidence: 1.0, reason: '', step: 0}]->(m)`,
  `MATCH (a:Function), (b:Method) WHERE a.id = 'func:train_step' AND b.id = 'method:ToyModel.forward'
   CREATE (a)-[:CodeRelation {type: 'CALLS', confidence: 1.0, reason: 'typed-callable', step: 0}]->(b)`,
  `MATCH (a:Method), (b:Method) WHERE a.id = 'method:ToyModel.forward' AND b.id = 'method:ToyModel.encode'
   CREATE (a)-[:CodeRelation {type: 'CALLS', confidence: 1.0, reason: 'self-bound-callable', step: 0}]->(b)`,
  `MATCH (a:Method), (b:Function) WHERE a.id = 'method:ToyModel.encode' AND b.id = 'func:normalize'
   CREATE (a)-[:CodeRelation {type: 'CALLS', confidence: 1.0, reason: 'same-file', step: 0}]->(b)`,
  `MATCH (a:Function), (p:Process) WHERE a.id = 'func:train_step' AND p.id = 'proc:model-flow'
   CREATE (a)-[:CodeRelation {type: 'STEP_IN_PROCESS', confidence: 1.0, reason: '', step: 1}]->(p)`,
  `MATCH (a:Method), (p:Process) WHERE a.id = 'method:ToyModel.forward' AND p.id = 'proc:model-flow'
   CREATE (a)-[:CodeRelation {type: 'STEP_IN_PROCESS', confidence: 1.0, reason: '', step: 2}]->(p)`,
  `MATCH (a:Method), (p:Process) WHERE a.id = 'method:ToyModel.encode' AND p.id = 'proc:model-flow'
   CREATE (a)-[:CodeRelation {type: 'STEP_IN_PROCESS', confidence: 1.0, reason: '', step: 3}]->(p)`,
  `MATCH (a:Function), (p:Process) WHERE a.id = 'func:normalize' AND p.id = 'proc:model-flow'
   CREATE (a)-[:CodeRelation {type: 'STEP_IN_PROCESS', confidence: 1.0, reason: '', step: 4}]->(p)`,
];

const CLASS_AGGREGATION_FTS_INDEXES: FTSIndexDef[] = [
  { table: 'Function', indexName: 'function_fts', columns: ['name', 'content', 'description'] },
  { table: 'Method', indexName: 'method_fts', columns: ['name', 'content', 'description'] },
  { table: 'Class', indexName: 'class_fts', columns: ['name', 'content', 'description'] },
  { table: 'File', indexName: 'file_fts', columns: ['name', 'content'] },
];

withTestLbugDB('local-backend-class-aggregation', (handle) => {
  describe('LocalBackend class aggregation', () => {
    let backend: LocalBackend;

    beforeAll(async () => {
      const ext = handle as typeof handle & { _backend?: LocalBackend };
      if (!ext._backend) {
        throw new Error('LocalBackend not initialized — afterSetup did not attach _backend to handle');
      }
      backend = ext._backend;
    });

    it('context aggregates owned methods, callers, callees, and processes for classes', async () => {
      const result = await backend.callTool('context', { name: 'ToyModel' });

      expect(result.status).toBe('found');
      expect(result.symbol.name).toBe('ToyModel');
      expect(result.owned_methods).toEqual(expect.arrayContaining([
        expect.objectContaining({ name: 'forward' }),
        expect.objectContaining({ name: 'encode' }),
      ]));
      expect(result.incoming.calls).toEqual(expect.arrayContaining([
        expect.objectContaining({
          name: 'train_step',
          via_methods: ['forward'],
        }),
      ]));
      expect(result.outgoing.calls).toEqual(expect.arrayContaining([
        expect.objectContaining({
          name: 'normalize',
          via_methods: ['encode'],
        }),
      ]));
      expect(result.processes).toEqual(expect.arrayContaining([
        expect.objectContaining({
          name: 'Training Through Model',
          via_methods: expect.arrayContaining(['forward', 'encode']),
        }),
      ]));
    });

    it('impact seeds class traversal from owned methods', async () => {
      const result = await backend.callTool('impact', {
        target: 'ToyModel',
        direction: 'upstream',
      });

      expect(result.risk).toBeDefined();
      expect(result.target).toEqual(expect.objectContaining({
        name: 'ToyModel',
        type: 'Class',
      }));
      expect(result.target.owned_methods).toEqual(expect.arrayContaining([
        expect.objectContaining({ name: 'forward' }),
        expect.objectContaining({ name: 'encode' }),
      ]));
      const directDeps = result.byDepth[1] || result.byDepth['1'] || [];
      expect(directDeps).toEqual(expect.arrayContaining([
        expect.objectContaining({ name: 'train_step' }),
      ]));
    });
  });
}, {
  seed: CLASS_AGGREGATION_SEED,
  ftsIndexes: CLASS_AGGREGATION_FTS_INDEXES,
  poolAdapter: true,
  afterSetup: async (handle) => {
    vi.mocked(listRegisteredRepos).mockResolvedValue([
      {
        name: 'test-repo',
        path: '/test/repo',
        storagePath: handle.tmpHandle.dbPath,
        indexedAt: new Date().toISOString(),
        lastCommit: 'abc123',
        stats: { files: 2, nodes: 7, communities: 0, processes: 1 },
      },
    ]);

    const backend = new LocalBackend();
    await backend.init();
    (handle as any)._backend = backend;
  },
});
