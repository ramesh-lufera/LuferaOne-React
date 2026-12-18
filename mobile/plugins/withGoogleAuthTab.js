const fs = require('node:fs/promises');
const path = require('node:path');
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const activity = 'com.luferatech.luferaone.auth.GoogleAuthTabActivity';

module.exports = function withGoogleAuthTab(config) {
  config = withAndroidManifest(config, mod => {
    const { manifest } = mod.modResults;
    manifest.queries ??= [];
    const queries = (manifest.queries[0] ??= {});
    const packages = (queries.package ??= []);
    if (!packages.some(entry => entry.$['android:name'] === 'com.android.chrome')) {
      packages.push({ $: { 'android:name': 'com.android.chrome' } });
    }
    const activities = (manifest.application[0].activity ??= []);
    if (!activities.some(entry => entry.$['android:name'] === activity)) {
      activities.push({ $: {
        'android:name': activity,
        'android:exported': 'false',
        'android:theme': '@android:style/Theme.Translucent.NoTitleBar',
      } });
    }
    return mod;
  });
  return withDangerousMod(config, ['android', async mod => {
    const target = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/java', ...activity.split('.')) + '.java';
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.copyFile(require.resolve('./GoogleAuthTabActivity.java'), target);
    return mod;
  }]);
};
