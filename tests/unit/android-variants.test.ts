const {
  applyAmountTrackerSchemes,
  applyAmountTrackerVariantsGradle,
} = require('../../plugins/with-amount-tracker-android-variants');

describe('Android product flavors', () => {
  test('preserves the stable identity and adds a distinct new identity', () => {
    const gradle = `react {\n}\n\nandroid {\n    signingConfigs {\n    }\n    buildTypes {\n        release {\n            // generated warning\n            signingConfig signingConfigs.debug\n        }\n    }\n}`;

    const configured = applyAmountTrackerVariantsGradle(gradle);

    expect(configured).toContain('applicationId "com.john.amounttracker"');
    expect(configured).toContain('resValue "string", "app_name", "AmountTracker"');
    expect(configured).toContain('applicationId "com.john.amounttracker.new"');
    expect(configured).toContain('resValue "string", "app_name", "Amount Tracker New"');
    expect(configured).toContain('amountTrackerTransactionDetectionEnabled: "false"');
    expect(configured).toContain('amountTrackerTransactionDetectionEnabled: "true"');
    expect(configured).toContain('debuggableVariants = ["stableDebug", "newAppDebug"]');
    expect(applyAmountTrackerVariantsGradle(configured)).toBe(configured);
  });

  test('turns fixed deep links into flavor placeholders', () => {
    const manifest = {
      manifest: {
        application: [
          {
            activity: [
              {
                'intent-filter': [
                  {
                    data: [
                      { $: { 'android:scheme': 'amounttracker' } },
                      { $: { 'android:scheme': 'exp+amount-tracker' } },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    };

    const configured = applyAmountTrackerSchemes(manifest);
    const data = configured.manifest.application[0].activity[0]['intent-filter'][0].data;
    expect(data[0].$['android:scheme']).toBe('${amountTrackerScheme}');
    expect(data[1].$['android:scheme']).toBe('${amountTrackerExpoScheme}');
    expect(configured.manifest.application[0].service).toEqual([
      {
        $: {
          'android:name':
            'com.amounttracker.transactionlistener.AmountTrackerNotificationListenerService',
          'android:enabled': '${amountTrackerTransactionDetectionEnabled}',
          'android:label': '@string/app_name',
          'tools:replace': 'android:label',
        },
      },
    ]);
  });
});
