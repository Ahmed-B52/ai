import { InvalidArgumentError } from '@ai-sdk/provider';

/**
 * Returns the base URL for Live API (WebSocket) endpoints, stripping a
 * trailing `/v1beta` or `/v1alpha` API version segment: Live API paths carry
 * their own version and are not nested under it.
 */
export function getRealtimeBaseURL(baseURL: string): URL {
  const url = new URL(baseURL);
  const pathSegments = url.pathname.split('/');
  const version = pathSegments.at(-1);

  if (version === 'v1beta' || version === 'v1alpha') {
    pathSegments.pop();
    url.pathname = pathSegments.join('/') || '/';
  }

  return url;
}

/**
 * Builds a Live API WebSocket URL for the given bidi service path
 * (e.g. `google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent`).
 */
export function getRealtimeWebSocketURL(
  baseURL: string,
  webSocketPath: string,
): URL {
  const url = getRealtimeBaseURL(baseURL);
  switch (url.protocol) {
    case 'https:':
      url.protocol = 'wss:';
      break;
    case 'http:':
      url.protocol = 'ws:';
      break;
    case 'wss:':
    case 'ws:':
      break;
    default:
      throw new InvalidArgumentError({
        argument: 'baseURL',
        message: 'Google Live baseURL must use http, https, ws, or wss.',
      });
  }
  url.pathname = `${url.pathname.replace(/\/$/, '')}/ws/${webSocketPath}`;
  return url;
}
