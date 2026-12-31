package com.navvidreza.simaticlad;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Downloads a signed update APK from varaholding.ir, verifies it, and opens
 * the Android package installer. Android still asks the user to confirm the
 * installation; a normal sideloaded app cannot silently replace itself.
 */
@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private static final String UPDATE_DIR = "updates";
    private static final String UPDATE_FILE = "simatic-lad-update.apk";
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void canInstall(PluginCall call) {
        JSObject result = new JSObject();
        result.put("canInstall", canRequestPackageInstalls());
        call.resolve(result);
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String urlValue = call.getString("url");
        String expectedSha256 = call.getString("sha256");
        Integer expectedVersionCode = call.getInt("expectedVersionCode");
        if (urlValue == null || expectedVersionCode == null || expectedVersionCode <= 0) {
            call.reject("Missing update URL or expected version");
            return;
        }

        executor.execute(() -> {
            try {
                URL url = new URL(urlValue);
                validateUpdateUrl(url);
                File apk = downloadApk(url);
                if (expectedSha256 != null && !expectedSha256.trim().isEmpty()) {
                    String actualSha256 = sha256(apk);
                    if (!actualSha256.equalsIgnoreCase(expectedSha256.trim())) {
                        //noinspection ResultOfMethodCallIgnored
                        apk.delete();
                        throw new SecurityException("Downloaded update hash does not match");
                    }
                }
                verifyApk(apk, expectedVersionCode);
                call.resolve(openInstallerOrPermissionSettings(apk));
            } catch (Exception ex) {
                call.reject(ex.getMessage() == null ? "Update download failed" : ex.getMessage(), ex);
            }
        });
    }

    @PluginMethod
    public void installDownloaded(PluginCall call) {
        try {
            File apk = updateFile();
            if (!apk.isFile() || apk.length() == 0) {
                call.reject("No downloaded update is available");
                return;
            }
            // Re-verify package, version and signer immediately before install.
            verifyApk(apk, -1);
            call.resolve(openInstallerOrPermissionSettings(apk));
        } catch (Exception ex) {
            call.reject(ex.getMessage() == null ? "Could not open the installer" : ex.getMessage(), ex);
        }
    }

    private void validateUpdateUrl(URL url) {
        String host = url.getHost();
        if (
            !"https".equalsIgnoreCase(url.getProtocol()) ||
            !("varaholding.ir".equalsIgnoreCase(host) || "www.varaholding.ir".equalsIgnoreCase(host)) ||
            !url.getPath().toLowerCase().endsWith(".apk")
        ) {
            throw new SecurityException("Update URL is not trusted");
        }
    }

    private File updateFile() {
        File dir = new File(getContext().getCacheDir(), UPDATE_DIR);
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        return new File(dir, UPDATE_FILE);
    }

    private File downloadApk(URL url) throws Exception {
        File target = updateFile();
        File partial = new File(target.getParentFile(), UPDATE_FILE + ".part");
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        connection.setConnectTimeout(20000);
        connection.setReadTimeout(60000);
        connection.setInstanceFollowRedirects(true);
        connection.setRequestProperty("Accept", "application/vnd.android.package-archive");
        connection.setRequestProperty("User-Agent", "SIMATIC-LAD-Studio-Updater");
        try {
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) {
                throw new IllegalStateException("Update download failed (HTTP " + status + ")");
            }
            validateUpdateUrl(connection.getURL());
            long total = connection.getContentLengthLong();
            long downloaded = 0;
            long lastNotifiedAt = 0;
            try (
                InputStream input = connection.getInputStream();
                FileOutputStream output = new FileOutputStream(partial, false)
            ) {
                byte[] buffer = new byte[64 * 1024];
                int read;
                while ((read = input.read(buffer)) != -1) {
                    output.write(buffer, 0, read);
                    downloaded += read;
                    long now = System.currentTimeMillis();
                    if (now - lastNotifiedAt >= 150 || downloaded == total) {
                        lastNotifiedAt = now;
                        notifyProgress(downloaded, total);
                    }
                }
                output.getFD().sync();
            }
            if (total > 0 && downloaded != total) {
                throw new IllegalStateException("Update download was incomplete");
            }
            if (target.exists() && !target.delete()) {
                throw new IllegalStateException("Could not replace the previous update file");
            }
            if (!partial.renameTo(target)) {
                throw new IllegalStateException("Could not finish the update download");
            }
            notifyProgress(downloaded, total > 0 ? total : downloaded);
            return target;
        } finally {
            connection.disconnect();
        }
    }

    private void notifyProgress(long bytes, long totalBytes) {
        JSObject data = new JSObject();
        data.put("bytes", bytes);
        data.put("totalBytes", totalBytes);
        data.put("percent", totalBytes > 0 ? Math.min(100, (bytes * 100) / totalBytes) : 0);
        notifyListeners("downloadProgress", data, false);
    }

    private String sha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream input = new FileInputStream(file)) {
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = input.read(buffer)) != -1) {
                digest.update(buffer, 0, read);
            }
        }
        StringBuilder hex = new StringBuilder();
        for (byte b : digest.digest()) {
            hex.append(String.format("%02x", b));
        }
        return hex.toString();
    }

    private void verifyApk(File apk, int expectedVersionCode) throws Exception {
        PackageManager packageManager = getContext().getPackageManager();
        int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
            ? PackageManager.GET_SIGNING_CERTIFICATES
            : PackageManager.GET_SIGNATURES;
        PackageInfo archive = packageManager.getPackageArchiveInfo(apk.getAbsolutePath(), flags);
        if (archive == null || archive.applicationInfo == null) {
            throw new SecurityException("Downloaded file is not a valid APK");
        }
        archive.applicationInfo.sourceDir = apk.getAbsolutePath();
        archive.applicationInfo.publicSourceDir = apk.getAbsolutePath();

        String ownPackage = getContext().getPackageName();
        if (!ownPackage.equals(archive.packageName)) {
            throw new SecurityException("Downloaded APK is for a different app");
        }
        long archiveVersion = PackageInfoCompat.getLongVersionCode(archive);
        PackageInfo installed = packageManager.getPackageInfo(ownPackage, flags);
        long installedVersion = PackageInfoCompat.getLongVersionCode(installed);
        if (archiveVersion <= installedVersion) {
            throw new SecurityException("Downloaded APK is not newer than the installed app");
        }
        if (expectedVersionCode > 0 && archiveVersion != expectedVersionCode) {
            throw new SecurityException("Downloaded APK version does not match the update feed");
        }
        if (!sameSigner(installed, archive)) {
            throw new SecurityException("Downloaded APK signer does not match the installed app");
        }
    }

    private boolean sameSigner(PackageInfo installed, PackageInfo archive) throws Exception {
        Signature[] installedSignatures = signaturesOf(installed);
        Signature[] archiveSignatures = signaturesOf(archive);
        if (installedSignatures.length == 0 || archiveSignatures.length == 0) return false;
        for (Signature installedSignature : installedSignatures) {
            for (Signature archiveSignature : archiveSignatures) {
                if (Arrays.equals(installedSignature.toByteArray(), archiveSignature.toByteArray())) {
                    return true;
                }
            }
        }
        return false;
    }

    private Signature[] signaturesOf(PackageInfo info) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            SigningInfo signingInfo = info.signingInfo;
            if (signingInfo == null) return new Signature[0];
            Signature[] signatures = signingInfo.hasMultipleSigners()
                ? signingInfo.getApkContentsSigners()
                : signingInfo.getSigningCertificateHistory();
            return signatures == null ? new Signature[0] : signatures;
        }
        return info.signatures == null ? new Signature[0] : info.signatures;
    }

    private boolean canRequestPackageInstalls() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.O ||
            getContext().getPackageManager().canRequestPackageInstalls();
    }

    private JSObject openInstallerOrPermissionSettings(File apk) {
        JSObject result = new JSObject();
        result.put("downloaded", true);
        if (!canRequestPackageInstalls()) {
            Intent settings = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            );
            settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(settings);
            result.put("status", "permission-required");
            return result;
        }

        Uri apkUri = FileProvider.getUriForFile(
            getContext(),
            getContext().getPackageName() + ".fileprovider",
            apk
        );
        Intent install = new Intent(Intent.ACTION_VIEW);
        install.setDataAndType(apkUri, "application/vnd.android.package-archive");
        install.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        getContext().startActivity(install);
        result.put("status", "installer-opened");
        return result;
    }
}
