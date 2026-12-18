package com.luferatech.luferaone.auth;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

/** Receive Chrome's Auth Tab result directly, without dispatching a second app link. */
public final class GoogleAuthTabActivity extends Activity {
    private static final String CHROME = "com.android.chrome";
    private static final int SIGN_IN = 1;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (savedInstanceState != null) return;

        String caller = getCallingPackage();
        String state = getIntent().getStringExtra("state");
        if ((!getPackageName().equals(caller) && !"host.exp.exponent".equals(caller))
                || state == null || !state.matches("[0-9a-f]{64}")) {
            finish();
            return;
        }

        Intent service = new Intent("android.support.customtabs.action.CustomTabsService")
                .addCategory("androidx.browser.auth.category.AuthTab").setPackage(CHROME);
        if (getPackageManager().resolveService(service, 0) == null) {
            unsupported();
            return;
        }

        String url = "https://reactapp.luferatech.com/mobile-sign-in#state=" + state
                + "&provider=google&remember=" + (getIntent().getBooleanExtra("remember", false) ? "1" : "0");
        // An unchecked terms box is still a sign-up request.
        if (getIntent().hasExtra("terms")) {
            url += "&mode=signup&terms=" + (getIntent().getBooleanExtra("terms", false) ? "1" : "0");
        }
        Intent tab = new Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage(CHROME);
        Bundle extras = new Bundle();
        extras.putBinder("android.support.customtabs.extra.SESSION", null);
        extras.putBoolean("androidx.browser.auth.extra.LAUNCH_AUTH_TAB", true);
        extras.putString("androidx.browser.auth.extra.REDIRECT_SCHEME", "luferaone");
        tab.putExtras(extras);
        try {
            startActivityForResult(tab, SIGN_IN);
        } catch (ActivityNotFoundException e) {
            unsupported();
        }
    }

    private void unsupported() {
        setResult(RESULT_FIRST_USER);
        finish();
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == SIGN_IN && result == RESULT_OK && data != null) {
            // Expo IntentLauncher exposes result extras intact, but stringifies the result Intent.
            setResult(RESULT_OK, new Intent().putExtra("returnUrl", data.getDataString()));
        }
        finish();
    }
}
