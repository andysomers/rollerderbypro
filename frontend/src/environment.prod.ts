export const environment = {
  production: true,
  backendUrl: '/api',
  titleSuffix: '',
  // A path is resolved against the page's origin: the web container proxies /auth to Keycloak.
  keycloak: {
    url: '/auth',
    realm: 'rollerderbypro',
    clientId: 'rollerderbypro-ui',
  },
};
