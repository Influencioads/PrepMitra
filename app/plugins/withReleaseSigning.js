/**
 * Signs Android release builds with the PrepMithra upload key, the same key as earlier app versions,
 * so each new APK installs as an update. The key file stays outside git:
 * PREPMITHRA_KEYSTORE_PROPS (or ../../release/keystore/keystore.properties from the repo root)
 * with storeFile, storePassword, keyAlias, keyPassword.
 */
const { withAppBuildGradle } = require('expo/config-plugins');

const BLOCK = `
// PrepMithra release signing (plugins/withReleaseSigning.js)
def pmKeystoreProps = new Properties()
def pmKeystoreFile = file(System.getenv('PREPMITHRA_KEYSTORE_PROPS') ?: '../../../../release/keystore/keystore.properties')
if (pmKeystoreFile.exists()) { pmKeystoreFile.withInputStream { pmKeystoreProps.load(it) } }
`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let g = cfg.modResults.contents;
    if (g.includes('PrepMithra release signing')) return cfg;
    g = g.replace(/^android \{/m, `${BLOCK}\nandroid {`);
    g = g.replace(
      /signingConfigs \{\s*debug \{/,
      `signingConfigs {
        release {
            if (pmKeystoreFile.exists()) {
                storeFile new File(pmKeystoreFile.parentFile, pmKeystoreProps['storeFile'])
                storePassword pmKeystoreProps['storePassword']
                keyAlias pmKeystoreProps['keyAlias']
                keyPassword pmKeystoreProps['keyPassword']
            }
        }
        debug {`,
    );
    // release buildType: use the release key when it is present
    g = g.replace(
      /(release \{[^{}]*?)signingConfig signingConfigs\.debug/s,
      '$1signingConfig pmKeystoreFile.exists() ? signingConfigs.release : signingConfigs.debug',
    );
    // Windows: C++ codegen paths pass 260 characters. CMake 3.31's ninja handles long paths
    // (with Windows LongPathsEnabled); the SDK default 3.22 does not.
    if (!g.includes('PrepMithra cmake version')) {
      g += `
// PrepMithra cmake version
android.externalNativeBuild.cmake.version = "3.31.1"
`;
    }
    cfg.modResults.contents = g;
    return cfg;
  });
};
