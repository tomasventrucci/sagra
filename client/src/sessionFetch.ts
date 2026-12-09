import { useOrderStore } from './store/useOrderStore';

export function installSessionFetch() {
  const original = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const response = await original(input, init);
    if (response.status === 401) {
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      const token = headers.get('authorization')?.replace(/^Bearer\s+/i, '');
      const state = useOrderStore.getState();
      if (url.origin === window.location.origin && url.pathname.startsWith('/api/') && url.pathname !== '/api/auth/logout' && token && state.isAuthenticated && state.sessionToken === token) {
        state.invalidateSession('La sessione non è più attiva. Potrebbe essere stata aperta da un’altra postazione oppure il server è stato riavviato.');
      }
    }
    return response;
  };
}
