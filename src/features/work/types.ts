/**
 * Work Mode — client domain types (pure, shared by Work Mode components).
 * Work Mode lives INSIDE the R1 Assistant; there is no separate IDE product.
 */

export interface WorkProject {
  id: string;
  name: string;
  description: string;
  visibility: 'private' | 'public';
  storage_provider: 'db' | 'drive' | 'r2';
  created_at: string;
  updated_at: string;
  role?: string;
}

export interface TreeNode {
  name: string;
  path: string;
  type: 'dir' | 'file';
  children?: TreeNode[];
}

export interface WorkFileMeta {
  id: string;
  path: string;
  mime: string;
  size_bytes: number;
  updated_at: string;
}

export interface WorkTodo {
  id: string;
  title: string;
  status: 'open' | 'doing' | 'done';
  position: number;
}

export interface ZenModel {
  id: string;
  label: string;
  providerID?: string;
  modelID?: string;
}

export interface AgentToolEvent {
  name: string;
  ok: boolean;
  summary: string;
}

export interface AgentUsage {
  input: number;
  output: number;
  reasoning: number;
  cost: number;
  model?: string;
}

export interface WorkChatMessage {
  id: string;
  role: 'user' | 'agent';
  text: string;
  tools?: AgentToolEvent[];
  at: number;
}

export type WorkPanel = 'files' | 'preview' | 'todos';
