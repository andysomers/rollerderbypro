export const environment = {
  production: false,
  backendUrl: '/api',
  titleSuffix: ' (DEV)',
  // A path is resolved against the page's origin: the web container proxies /auth to Keycloak.
  keycloak: {
    url: '/auth',
    realm: 'rollerderbypro',
    clientId: 'rollerderbypro-ui',
  },
};
