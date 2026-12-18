const { withAndroidManifest } = require('@expo/config-plugins');

module.exports = function withSmsReceiver(config) {
  return withAndroidManifest(config, (configWithManifest) => {
    const manifest = configWithManifest.modResults.manifest;
    const permissions = manifest['uses-permission'] ?? [];
    for (const permission of [
      'android.permission.RECEIVE_SMS',
      'android.permission.POST_NOTIFICATIONS',
    ]) {
      if (!permissions.some((entry) => entry.$['android:name'] === permission)) {
        permissions.push({ $: { 'android:name': permission } });
      }
    }
    manifest['uses-permission'] = permissions;

    const application = manifest.application?.[0];
    if (!application) throw new Error('SMS receiver plugin could not find the Android application entry.');
    application.receiver ??= [];
    const receiverName = 'com.expensetracker.mobile.smscapture.SmsReceiver';
    if (!application.receiver.some((entry) => entry.$['android:name'] === receiverName)) {
      application.receiver.push({
        $: {
          'android:name': receiverName,
          'android:enabled': 'true',
          'android:exported': 'true',
          'android:permission': 'android.permission.BROADCAST_SMS',
        },
        'intent-filter': [{
          action: [{ $: { 'android:name': 'android.provider.Telephony.SMS_RECEIVED' } }],
        }],
      });
    }
    return configWithManifest;
  });
};
