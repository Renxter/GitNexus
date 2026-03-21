export interface SymbolDefinition {
  nodeId: string;
  filePath: string;
  type: string; // 'Function', 'Class', etc.
  parameterCount?: number;
  /** Raw return type text extracted from AST (e.g. 'User', 'Promise<User>') */
  returnType?: string;
  /** Links Method/Constructor to owning Class/Struct/Trait nodeId */
  ownerId?: string;
}

export interface SymbolTable {
  /**
   * Register a new symbol definition
   */
  add: (
    filePath: string,
    name: string,
    nodeId: string,
    type: string,
    metadata?: { parameterCount?: number; returnType?: string; ownerId?: string }
  ) => void;
  
  /**
   * High Confidence: Look for a symbol specifically inside a file
   * Returns the Node ID if found
   */
  lookupExact: (filePath: string, name: string) => string | undefined;
  
  /**
   * High Confidence: Look for a symbol in a specific file, returning full definition.
   * Includes type information needed for heritage resolution (Class vs Interface).
   */
  lookupExactFull: (filePath: string, name: string) => SymbolDefinition | undefined;

  /**
   * High Confidence: Look for a symbol in a specific file owned by a specific container.
   * Used for class-owned same-name methods (for example Python `forward` methods in one file).
   */
  lookupOwned: (filePath: string, ownerId: string, name: string) => string | undefined;

  /**
   * High Confidence: Like lookupOwned(), but returns full symbol metadata.
   */
  lookupOwnedFull: (filePath: string, ownerId: string, name: string) => SymbolDefinition | undefined;

  /**
   * Low Confidence: Look for a symbol anywhere in the project
   * Used when imports are missing or for framework magic
   */
  lookupFuzzy: (name: string) => SymbolDefinition[];
  
  /**
   * Debugging: See how many symbols are tracked
   */
  getStats: () => { fileCount: number; globalSymbolCount: number };
  
  /**
   * Cleanup memory
   */
  clear: () => void;
}

export const createSymbolTable = (): SymbolTable => {
  // 1. File-Specific Index — stores full SymbolDefinition for O(1) lookupExactFull
  // Structure: FilePath -> (SymbolName -> SymbolDefinition)
  const fileIndex = new Map<string, Map<string, SymbolDefinition>>();

  // 1b. Owner-aware file index for same-file same-name owned callables
  // Structure: FilePath -> (OwnerId -> (SymbolName -> SymbolDefinition))
  const ownedFileIndex = new Map<string, Map<string, Map<string, SymbolDefinition>>>();

  // 2. Global Reverse Index (The "Backup")
  // Structure: SymbolName -> [List of Definitions]
  const globalIndex = new Map<string, SymbolDefinition[]>();

  const add = (
    filePath: string,
    name: string,
    nodeId: string,
    type: string,
    metadata?: { parameterCount?: number; returnType?: string; ownerId?: string }
  ) => {
    const def: SymbolDefinition = {
      nodeId,
      filePath,
      type,
      ...(metadata?.parameterCount !== undefined ? { parameterCount: metadata.parameterCount } : {}),
      ...(metadata?.returnType !== undefined ? { returnType: metadata.returnType } : {}),
      ...(metadata?.ownerId !== undefined ? { ownerId: metadata.ownerId } : {}),
    };

    // A. Add to File Index (shared reference — zero additional memory)
    if (!fileIndex.has(filePath)) {
      fileIndex.set(filePath, new Map());
    }
    fileIndex.get(filePath)!.set(name, def);

    if (def.ownerId) {
      if (!ownedFileIndex.has(filePath)) {
        ownedFileIndex.set(filePath, new Map());
      }
      const fileOwners = ownedFileIndex.get(filePath)!;
      if (!fileOwners.has(def.ownerId)) {
        fileOwners.set(def.ownerId, new Map());
      }
      fileOwners.get(def.ownerId)!.set(name, def);
    }

    // B. Add to Global Index (same object reference)
    if (!globalIndex.has(name)) {
      globalIndex.set(name, []);
    }
    globalIndex.get(name)!.push(def);
  };

  const lookupExact = (filePath: string, name: string): string | undefined => {
    return fileIndex.get(filePath)?.get(name)?.nodeId;
  };

  const lookupExactFull = (filePath: string, name: string): SymbolDefinition | undefined => {
    return fileIndex.get(filePath)?.get(name);
  };

  const lookupOwned = (filePath: string, ownerId: string, name: string): string | undefined => {
    return ownedFileIndex.get(filePath)?.get(ownerId)?.get(name)?.nodeId;
  };

  const lookupOwnedFull = (filePath: string, ownerId: string, name: string): SymbolDefinition | undefined => {
    return ownedFileIndex.get(filePath)?.get(ownerId)?.get(name);
  };

  const lookupFuzzy = (name: string): SymbolDefinition[] => {
    return globalIndex.get(name) || [];
  };

  const getStats = () => ({
    fileCount: fileIndex.size,
    globalSymbolCount: globalIndex.size
  });

  const clear = () => {
    fileIndex.clear();
    ownedFileIndex.clear();
    globalIndex.clear();
  };

  return { add, lookupExact, lookupExactFull, lookupOwned, lookupOwnedFull, lookupFuzzy, getStats, clear };
};
