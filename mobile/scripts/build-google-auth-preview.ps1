# Expo Go cannot embed project activities. Build the same activity as a debug-only
# companion. Install the resulting APK on the Expo Go device with adb install -r.
$ErrorActionPreference = 'Stop'
$sdk = $env:ANDROID_HOME
$tools = Join-Path $sdk 'build-tools/36.0.0'
$android = Join-Path $sdk 'platforms/android-36/android.jar'
$source = Join-Path $PSScriptRoot '../plugins/GoogleAuthTabActivity.java'
$out = New-Item -ItemType Directory -Force -Path (Join-Path $PSScriptRoot '../.expo/google-auth-preview')
$previousPath = $env:Path
function Invoke-AndroidBuildTool {
    $exe, $arguments = $args
    & $exe @arguments
    if ($LASTEXITCODE) { throw "$exe failed with exit code $LASTEXITCODE" }
}

Push-Location $out
try {
    $env:Path = "$env:JAVA_HOME\bin;$previousPath"
    @'
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="com.luferatech.luferaone.auth.preview">
    <uses-sdk android:minSdkVersion="24" android:targetSdkVersion="36"/>
    <queries><package android:name="com.android.chrome"/></queries>
    <application android:label="LuferaOne Google Auth Preview" android:allowBackup="false">
        <activity android:name="com.luferatech.luferaone.auth.GoogleAuthTabActivity"
            android:exported="true" android:theme="@android:style/Theme.Translucent.NoTitleBar"/>
    </application>
</manifest>
'@ | Set-Content -Encoding ASCII AndroidManifest.xml
    Invoke-AndroidBuildTool javac --release 8 -classpath $android -d . $source
    Invoke-AndroidBuildTool "$tools/d8.bat" --lib $android --min-api 24 --output . com/luferatech/luferaone/auth/GoogleAuthTabActivity.class
    Invoke-AndroidBuildTool "$tools/aapt.exe" package -f -M AndroidManifest.xml -I $android -F unsigned.apk
    Invoke-AndroidBuildTool "$tools/aapt.exe" add unsigned.apk classes.dex
    Invoke-AndroidBuildTool "$tools/zipalign.exe" -f 4 unsigned.apk aligned.apk
    if (!(Test-Path debug.keystore)) {
        Invoke-AndroidBuildTool keytool -genkeypair -keystore debug.keystore -alias preview -keyalg RSA -validity 3650 -storepass android -keypass android -dname 'CN=LuferaOne Preview'
    }
    Invoke-AndroidBuildTool "$tools/apksigner.bat" sign --ks debug.keystore --ks-pass pass:android --out preview.apk aligned.apk
    Write-Output (Resolve-Path preview.apk).Path
} finally {
    Pop-Location
    $env:Path = $previousPath
}
