import type { ProviderClient, ProviderDefinition } from './types';

type ClientFactory = (definition: ProviderDefinition) => ProviderClient;

const definitions = new Map<string, ProviderDefinition>();
const factories = new Map<string, ClientFactory>();
const clients = new Map<string, ProviderClient>();

export function registerProvider(definition: ProviderDefinition, factory: ClientFactory): void {
  if (!definition?.id || typeof definition.id !== 'string') {
    throw new Error('Provider definition requires an id');
  }
  definitions.set(definition.id, definition);
  factories.set(definition.id, factory);
  clients.delete(definition.id);
}

export function unregisterProvider(providerId: string): void {
  definitions.delete(providerId);
  factories.delete(providerId);
  clients.delete(providerId);
}

export function getProviderDefinition(providerId: string): ProviderDefinition | undefined {
  return definitions.get(providerId);
}

export function isRegisteredProvider(providerId: string): boolean {
  return definitions.has(providerId);
}

export function getProviderClient(providerId: string): ProviderClient | undefined {
  const cached = clients.get(providerId);
  if (cached) return cached;
  const definition = definitions.get(providerId);
  const factory = factories.get(providerId);
  if (!definition || !factory) return undefined;
  const client = factory(definition);
  clients.set(providerId, client);
  return client;
}

export function listProviderDefinitions(): ProviderDefinition[] {
  return Array.from(definitions.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function listProviderIds(): string[] {
  return Array.from(definitions.keys()).sort();
}
