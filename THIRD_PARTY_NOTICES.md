# Third-party notices

This repository includes the following third-party assets. The project's own code is
under the MIT license (see `LICENSE`); these files keep their own licenses.

| Asset | Where | License |
|---|---|---|
| Teko font, © 2023 The Teko Project Authors | `frontend/src/assets/fonts/teko.ttf`, `docker/keycloak/themes/rollerderbypro/login/resources/fonts/teko.ttf` | SIL Open Font License 1.1, full text next to each copy (`OFL.txt`) |
| Material Symbols icons, © Google LLC | `frontend/src/assets/img/icon_*.svg` (except `icon_logo*.svg`) | Apache License 2.0, https://www.apache.org/licenses/LICENSE-2.0 |

npm and PyPI dependencies are not included in the repository; they are installed at
build time under their own licenses (see `frontend/package.json` and
`backend/requirements.txt`). The Keycloak login theme extends Keycloak's own
`keycloak.v2` theme (Apache License 2.0), which ships inside the Keycloak image.
