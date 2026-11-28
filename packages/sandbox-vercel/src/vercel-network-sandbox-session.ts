import {
  HarnessCapabilityUnsupportedError,
  type HarnessV1ModelCredential,
  type HarnessV1NetworkPolicy,
  type HarnessV1NetworkSandboxSession,
} from '@ai-sdk/harness';
import type { Experimental_SandboxSession as SandboxSession } from '@ai-sdk/provider-utils';
import type {
  Sandbox,
  NetworkPolicy,
  NetworkPolicyRule,
} from '@vercel/sandbox';
import { VercelSandboxSession } from './vercel-sandbox-session';

const VERCEL_PROVIDER_ID = 'vercel-sandbox';

/**
 * `HarnessV1NetworkSandboxSession` backed by a `@vercel/sandbox` `Sandbox`. The
 * provider's `create()` returns one of these. It extends
 * {@link VercelSandboxSession} with the infra surface (ports, lifecycle,
 * network policy). It owns the sandbox's lifecycle only when the provider
 * created it; when the provider was given an existing sandbox, `stop()` and
 * `destroy()` are no-ops (caller retains ownership).
 */
export class VercelNetworkSandboxSession
  extends VercelSandboxSession
  implements HarnessV1NetworkSandboxSession
{
  readonly id: string;
  readonly defaultWorkingDirectory: string;
  private readonly ownsLifecycle: boolean;

  constructor(input: { sandbox: Sandbox; ownsLifecycle: boolean }) {
    super(input.sandbox);
    this.ownsLifecycle = input.ownsLifecycle;
    this.id = input.sandbox.name;
    this.defaultWorkingDirectory = input.sandbox.currentSession().cwd;
  }

  get ports(): ReadonlyArray<number> {
    return this.sandbox.routes.map(route => route.port);
  }

  restricted(): SandboxSession {
    return new VercelSandboxSession(this.sandbox);
  }

  getPortUrl = async (options: {
    port: number;
    protocol?: 'http' | 'https' | 'ws';
  }): Promise<string> => {
    const exposedPorts = this.ports;
    if (!exposedPorts.includes(options.port)) {
      throw new HarnessCapabilityUnsupportedError({
        harnessId: VERCEL_PROVIDER_ID,
        message: `Port ${options.port} is not exposed on this sandbox. Exposed ports: [${exposedPorts.join(', ')}].`,
      });
    }
    const protocol = options.protocol ?? 'https';
    const url = new URL(this.sandbox.domain(options.port));
    const isSecure = url.protocol === 'https:';
    switch (protocol) {
      case 'http':
        url.protocol = isSecure ? 'https:' : 'http:';
        break;
      case 'https':
        url.protocol = 'https:';
        break;
      case 'ws':
        url.protocol = isSecure ? 'wss:' : 'ws:';
        break;
    }
    return url.toString();
  };

  setNetworkPolicy = async (policy: HarnessV1NetworkPolicy): Promise<void> => {
    await this.sandbox.update({ networkPolicy: toVercelPolicy(policy) });
  };

  configureModelCredential = async (
    credential: HarnessV1ModelCredential,
    options?: { abortSignal?: AbortSignal },
  ): Promise<void> => {
    if (!this.ownsLifecycle) {
      throw modelCredentialUnsupported(
        'Model credentials require a dedicated, provider-created sandbox.',
      );
    }
    const policy = withModelCredential(this.sandbox.networkPolicy, credential);
    try {
      // Apply to the active session only. Resume configures a new session
      // again, so reusable keys do not become persistent sandbox settings.
      await this.sandbox.updateNetworkPolicy(
        policy,
        options?.abortSignal ? { signal: options.abortSignal } : undefined,
      );
    } catch {
      options?.abortSignal?.throwIfAborted();
      // SDK errors from a policy update may contain its credential headers.
      throw modelCredentialUnsupported(
        'Could not configure sandbox model credential brokering.',
      );
    }
  };

  setPorts = async (
    ports: ReadonlyArray<number>,
    options?: { abortSignal?: AbortSignal },
  ): Promise<void> => {
    await this.sandbox.update(
      { ports: [...ports] },
      options?.abortSignal ? { signal: options.abortSignal } : undefined,
    );
  };

  stop = async (): Promise<void> => {
    if (!this.ownsLifecycle) return;
    await this.sandbox.stop();
  };

  destroy = async (): Promise<void> => {
    if (!this.ownsLifecycle) return;
    await this.sandbox.stop().catch(() => {});
    await this.sandbox.delete();
  };
}

function modelCredentialUnsupported(message: string) {
  return new HarnessCapabilityUnsupportedError({
    harnessId: VERCEL_PROVIDER_ID,
    message,
  });
}

function withModelCredential(
  policy: NetworkPolicy | undefined,
  { baseUrl, routes, headers }: HarnessV1ModelCredential,
): NetworkPolicy {
  const url = URL.canParse(baseUrl) ? new URL(baseUrl) : undefined;
  if (
    !url ||
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !/^(?:[a-z0-9-]+\.)+[a-z0-9-]+$/.test(url.hostname) ||
    /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname)
  ) {
    throw modelCredentialUnsupported(
      'Model credential brokering requires an HTTPS base URL with a DNS hostname and no custom port, credentials, query or fragment.',
    );
  }

  const host = url.hostname;
  const existing = typeof policy === 'object' ? policy : undefined;
  const allow: Record<string, NetworkPolicyRule[]> =
    policy == null || policy === 'allow-all'
      ? { '*': [] }
      : Array.isArray(existing?.allow)
        ? Object.fromEntries(existing.allow.map(domain => [domain, []]))
        : { ...existing?.allow };

  // Do not widen a restrictive policy or replace a caller's firewall rules.
  const rules = allow[host] ?? allow['*'];
  if (rules == null || rules.length > 0) {
    throw modelCredentialUnsupported(
      'Model credential brokering requires an explicit model host or catch-all allow rule without existing transforms.',
    );
  }
  const prefix = url.pathname.replace(/\/+$/, '');
  return {
    ...existing,
    allow: {
      ...allow,
      [host]: routes.map(({ method, path }) => ({
        match: { method: [method], path: { exact: `${prefix}${path}` } },
        // Pin the HTTP Host as well as SNI on any credentialed request.
        transform: [{ headers: { ...headers, host } }],
      })),
    },
  };
}

export function toVercelPolicy(policy: HarnessV1NetworkPolicy): NetworkPolicy {
  switch (policy.mode) {
    case 'allow-all':
      return 'allow-all';
    case 'deny-all':
      return 'deny-all';
    case 'custom': {
      const result: Extract<NetworkPolicy, { allow?: unknown }> = {};
      const { allowedHosts, allowedCIDRs, deniedCIDRs } = policy;
      if (allowedHosts != null && allowedHosts.length > 0) {
        result.allow = [...allowedHosts];
      }
      if (
        (allowedCIDRs != null && allowedCIDRs.length > 0) ||
        (deniedCIDRs != null && deniedCIDRs.length > 0)
      ) {
        result.subnets = {
          ...(allowedCIDRs != null && allowedCIDRs.length > 0
            ? { allow: [...allowedCIDRs] }
            : {}),
          ...(deniedCIDRs != null && deniedCIDRs.length > 0
            ? { deny: [...deniedCIDRs] }
            : {}),
        };
      }
      if (result.allow == null && result.subnets == null) {
        throw new HarnessCapabilityUnsupportedError({
          harnessId: VERCEL_PROVIDER_ID,
          message:
            'Custom network policy requires at least one of allowedHosts or allowedCIDRs to be non-empty.',
        });
      }
      return result;
    }
  }
}
