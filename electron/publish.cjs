// Where installed copies look for updates and where `npm run desktop:release` uploads them.
// electron-builder bakes this into resources/app-update.yml and latest.yml. The repository must be public:
// installed apps download the release files without a token.
module.exports = {
  provider: 'github',
  owner: 'xybersoft-it',
  repo: 'posibli-builder',
  releaseType: 'release',
};
